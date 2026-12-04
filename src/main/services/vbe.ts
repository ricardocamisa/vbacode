/**
 * Windows-only bridge to the real Excel VBE.
 *
 * The renderer never talks to COM directly. This service writes a short
 * PowerShell program to a private temp folder, passes the request through a
 * JSON file (no shell interpolation), and reads a JSON result. A timeout kills
 * the dedicated Excel process so a modal VBE dialog can never freeze the app.
 */

import { spawn } from 'node:child_process'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { VbeRunRequest, VbeRunResult, VbeStatus } from '../../shared/api'
import { activeProject } from './projects'

const RUNNER = String.raw`param(
  [Parameter(Mandatory = $true)][string]$RequestPath,
  [Parameter(Mandatory = $true)][string]$ResultPath
)
$ErrorActionPreference = 'Stop'

function Save-Result([hashtable]$Payload) {
  $Payload | ConvertTo-Json -Compress -Depth 5 | Set-Content -LiteralPath $ResultPath -Encoding UTF8
}

$request = Get-Content -Raw -LiteralPath $RequestPath | ConvertFrom-Json
$excel = $null
$wb = $null
try {
  $excel = New-Object -ComObject Excel.Application
  $excel.Visible = $false
  $excel.DisplayAlerts = $false
  $excel.AutomationSecurity = 1

  Add-Type -Namespace VBACODE -Name Win32 -MemberDefinition @'
[DllImport("user32.dll")]
public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint processId);
'@
  $processId = 0
  [VBACODE.Win32]::GetWindowThreadProcessId([IntPtr]$excel.Hwnd, [ref]$processId) | Out-Null
  @{ pid = [int]$processId; started = (Get-Date).ToUniversalTime().ToString('o') } |
    ConvertTo-Json -Compress | Set-Content -LiteralPath ($ResultPath + '.pid') -Encoding UTF8

  if ($request.mode -eq 'probe') {
    Save-Result @{
      ok = $true
      code = 'EXCEL_OK'
      message = "Excel $($excel.Version) disponível para automação."
      excelVersion = [string]$excel.Version
    }
    return
  }

  $wb = $excel.Workbooks.Open([string]$request.path, 0, $false)

  if ($request.mode -eq 'compile') {
    # Windows PowerShell 5.1 cannot bind Excel's VBE property through the
    # type library; late-bound InvokeMember works on both 5.1 and 7.
    $vbe = [System.__ComObject].InvokeMember('VBE', [System.Reflection.BindingFlags]::GetProperty, $null, $excel, $null)
    if ($null -eq $vbe) {
      throw 'O editor VBE não está disponível nesta instalação do Excel.'
    }
    $bars = [System.__ComObject].InvokeMember('CommandBars', [System.Reflection.BindingFlags]::GetProperty, $null, $vbe, $null)
    $compile = [System.__ComObject].InvokeMember('FindControl', [System.Reflection.BindingFlags]::InvokeMethod, $null, $bars, @(1, 578))
    if ($null -eq $compile) {
      throw 'O comando Compile do VBE não está disponível nesta instalação do Office.'
    }
    $compile.Execute()
    Save-Result @{
      ok = $true
      code = 'VBE_COMPILED'
      message = 'Projecto compilado no VBE do Excel.'
    }
    return
  }

  $macro = [string]$request.macro
  $runName = "'" + $wb.Name.Replace("'", "''") + "'!" + $macro
  $null = $excel.Run($runName)
  Save-Result @{
    ok = $true
    code = 'VBE_RUN_OK'
    message = "Macro executada: $macro"
  }
} catch {
  $message = $_.Exception.Message
  $code = 'VBE_ERROR'
  if ($message -match 'not trusted|não é confiável|não confiável|Trust access|confiança no acesso') {
    $code = 'VB_TRUST_ACCESS'
  } elseif ($message -match '0x80040154|Class not registered|não está registado|não está registrado') {
    $code = 'EXCEL_NOT_AVAILABLE'
  } elseif ($message -match 'Cannot run the macro|Não é possível executar a macro') {
    $code = 'VBE_MACRO_NOT_FOUND'
  }
  Save-Result @{ ok = $false; code = $code; message = $message }
} finally {
  if ($null -ne $wb) {
    try { $wb.Close($false) } catch {}
  }
  if ($null -ne $excel) {
    try { $excel.Quit() } catch {}
    try { [System.Runtime.InteropServices.Marshal]::ReleaseComObject($excel) | Out-Null } catch {}
  }
}
`

function powershellPath(): string {
  return process.platform === 'win32' ? 'powershell.exe' : ''
}

let statusCache: { value: VbeStatus; at: number } | null = null

interface RunnerResult {
  ok?: boolean
  code?: string
  message?: string
  excelVersion?: string
  components?: number
}

async function execute(
  mode: 'probe' | VbeRunRequest['mode'],
  payload: Record<string, unknown>,
  timeoutMs: number
): Promise<RunnerResult> {
  if (process.platform !== 'win32') {
    return {
      ok: false,
      code: 'UNSUPPORTED_PLATFORM',
      message: 'A execução VBE só está disponível no Windows com Microsoft Excel instalado.'
    }
  }

  const directory = await mkdtemp(join(tmpdir(), 'vbacode-vbe-'))
  const requestPath = join(directory, 'request.json')
  const resultPath = join(directory, 'result.json')
  const scriptPath = join(directory, 'runner.ps1')
  try {
    await writeFile(requestPath, '\uFEFF' + JSON.stringify({ mode, ...payload, timeoutMs }), 'utf8')
    // Windows PowerShell 5.1 reads UTF-8 without BOM as ANSI, which corrupts
    // accented messages and paths. The BOM keeps the embedded runner readable.
    await writeFile(scriptPath, '\uFEFF' + RUNNER, 'utf8')

    const child = spawn(
      powershellPath(),
      [
        '-NoProfile',
        '-NonInteractive',
        '-ExecutionPolicy',
        'Bypass',
        '-File',
        scriptPath,
        '-RequestPath',
        requestPath,
        '-ResultPath',
        resultPath
      ],
      { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }
    )
    let stderr = ''
    child.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString()
    })

    const timedOut = await new Promise<boolean>((resolve) => {
      let settled = false
      const timer = setTimeout(() => {
        if (settled) return
        settled = true
        resolve(true)
      }, timeoutMs)
      child.on('exit', () => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        resolve(false)
      })
      child.on('error', () => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        resolve(false)
      })
    })

    if (timedOut) {
      await killExcel(resultPath)
      child.kill()
      const seconds = Math.round(timeoutMs / 1000)
      return {
        ok: false,
        code: mode === 'compile' ? 'VBE_COMPILE_TIMEOUT' : 'VBE_RUN_TIMEOUT',
        message:
          mode === 'compile'
            ? `O VBE não respondeu em ${seconds} segundos. Normalmente isto acontece quando existe um erro de compilação que abre uma caixa de diálogo modal. Corrija os erros indicados pelo analisador e tente novamente.`
            : `A macro não terminou em ${seconds} segundos. Pode estar à espera de um MsgBox, InputBox ou de uma caixa de diálogo do próprio Excel. A instância de teste foi fechada.`
      }
    }

    try {
      const text = await readFile(resultPath, 'utf8')
      return JSON.parse(text.replace(/^\uFEFF/, '')) as RunnerResult
    } catch {
      return {
        ok: false,
        code: 'VBE_NO_RESULT',
        message: stderr.trim() || 'O processo do VBE terminou sem devolver um resultado.'
      }
    }
  } finally {
    await rm(directory, { recursive: true, force: true }).catch(() => undefined)
  }
}

async function killExcel(resultPath: string): Promise<void> {
  try {
    const status = JSON.parse(
      (await readFile(`${resultPath}.pid`, 'utf8')).replace(/^\uFEFF/, '')
    ) as { pid?: number }
    if (status.pid && status.pid > 0) {
      await new Promise<void>((resolve) => {
        const killer = spawn('taskkill.exe', ['/PID', String(status.pid), '/T', '/F'], {
          windowsHide: true,
          stdio: 'ignore'
        })
        killer.on('exit', () => resolve())
        killer.on('error', () => resolve())
      })
    }
  } catch {
    // The process may have exited before writing its PID.
  }
}

export async function vbeStatus(): Promise<VbeStatus> {
  if (process.platform !== 'win32') {
    return {
      available: false,
      platform: process.platform,
      message: 'A compilação e execução VBE exigem Windows com Microsoft Excel.'
    }
  }
  const cached = statusCache
  if (cached && Date.now() - cached.at < 10 * 60 * 1000) return cached.value
  // A cold Excel start with Office add-ins can take 15–30 seconds. The probe is
  // cached after the first success so opening the dialog stays instant.
  const probe = await execute('probe', {}, 45000)
  const value: VbeStatus = {
    available: Boolean(probe.ok),
    platform: process.platform,
    excelVersion: probe.excelVersion,
    message: probe.message ?? 'Não foi possível contactar o Excel.'
  }
  if (value.available) statusCache = { value, at: Date.now() }
  return value
}

export async function vbeRun(request: VbeRunRequest): Promise<VbeRunResult> {
  const state = activeProject()
  if (!state) throw new Error('Nenhum projecto aberto.')
  if (request.mode !== 'compile' && request.mode !== 'run') {
    throw new Error('Modo VBE inválido.')
  }
  if (request.mode === 'run') {
    if (
      !request.macro ||
      !/^[A-Za-z][A-Za-z0-9_]{0,30}(?:\.[A-Za-z][A-Za-z0-9_]{0,30})?$/.test(request.macro)
    ) {
      throw new Error('Nome de macro inválido.')
    }
  }

  const started = performance.now()
  const timeout = request.mode === 'compile' ? 45000 : 60000
  const result = await execute(
    request.mode,
    {
      path: state.path,
      macro: request.macro
    },
    timeout
  )
  return {
    ok: Boolean(result.ok),
    mode: request.mode,
    code: result.code ?? 'VBE_ERROR',
    message: result.message ?? 'O VBE não devolveu uma mensagem.',
    components: result.components,
    durationMs: Math.round((performance.now() - started) * 10) / 10
  }
}
