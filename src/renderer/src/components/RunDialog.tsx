import { useEffect, useMemo, useState } from 'react'
import { AlertTriangle, CheckCircle2, Hammer, Loader2, Play, RefreshCw, X } from 'lucide-react'
import type { VbeRunResult, VbeStatus } from '../../../shared/api'
import type { VbaProject } from '../../../core/vba/model'
import { listRunnableMacros } from '../../../core/vba/runtime'

interface RunDialogProps {
  project: VbaProject
  blockingErrors: number
  onSave: () => Promise<boolean>
  onLog: (line: string) => void
  onClose: () => void
}

type Running = 'compile' | 'run' | null

export function RunDialog(props: RunDialogProps): React.JSX.Element {
  const macros = useMemo(() => listRunnableMacros(props.project), [props.project])
  const [selected, setSelected] = useState(macros[0]?.qualified ?? '')
  const [status, setStatus] = useState<VbeStatus | null>(null)
  const [statusError, setStatusError] = useState<string | null>(null)
  const [running, setRunning] = useState<Running>(null)
  const [result, setResult] = useState<VbeRunResult | null>(null)

  const refreshStatus = (): void => {
    setStatus(null)
    setStatusError(null)
    void window.api.vbe
      .status()
      .then(setStatus)
      .catch((reason: unknown) =>
        setStatusError(reason instanceof Error ? reason.message : 'Falha ao contactar o Excel.')
      )
  }

  useEffect(() => {
    let cancelled = false
    window.api.vbe
      .status()
      .then((value) => {
        if (!cancelled) setStatus(value)
      })
      .catch((reason: unknown) => {
        if (!cancelled)
          setStatusError(reason instanceof Error ? reason.message : 'Falha ao contactar o Excel.')
      })
    return () => {
      cancelled = true
    }
  }, [])

  const blocked = props.blockingErrors > 0
  const available = Boolean(status?.available)
  const canRun = available && !running && !blocked && Boolean(selected)

  const execute = async (mode: 'compile' | 'run'): Promise<void> => {
    if (!available || blocked || running) return
    setRunning(mode)
    setResult(null)
    props.onLog(
      mode === 'compile' ? '[VBE] A compilar o projecto no Excel…' : `[VBE] A executar ${selected}…`
    )
    try {
      const saved = await props.onSave()
      if (!saved) {
        props.onLog('[VBE] Execução cancelada: o projecto não foi guardado.')
        return
      }
      const response = await window.api.vbe.run({
        mode,
        ...(mode === 'run' ? { macro: selected } : {})
      })
      setResult(response)
      props.onLog(`[VBE] ${response.ok ? 'OK' : 'ERRO'} (${response.code}) ${response.message}`)
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : 'Falha na ponte VBE.'
      props.onLog(`[VBE] ERRO ${message}`)
      setResult({
        ok: false,
        mode,
        code: 'VBE_BRIDGE_ERROR',
        message,
        durationMs: 0
      })
    } finally {
      setRunning(null)
    }
  }

  return (
    <div className="overlay" onClick={props.onClose}>
      <div className="dialog run-dialog" onClick={(event) => event.stopPropagation()}>
        <div className="dialog-header">
          <h3>Run &amp; Compile</h3>
          <button className="icon-btn" onClick={props.onClose} title="Fechar">
            <X size={15} />
          </button>
        </div>
        <div className="dialog-body">
          <div className="run-status">
            <span className={`run-dot ${available ? 'online' : 'offline'}`} />
            <span>
              {status
                ? status.message
                : statusError
                  ? statusError
                  : 'A contactar o Microsoft Excel…'}
            </span>
            <button className="icon-btn" onClick={refreshStatus} title="Voltar a verificar">
              <RefreshCw size={13} />
            </button>
          </div>

          {status?.available ? (
            <>
              <fieldset>
                <legend>Compilar</legend>
                <p className="run-help">
                  Compila o projecto guardado no VBE real do Excel. As macros não são executadas.
                </p>
                <button
                  className="btn"
                  disabled={!available || blocked || Boolean(running)}
                  onClick={() => void execute('compile')}
                >
                  {running === 'compile' ? (
                    <Loader2 size={13} className="spin" />
                  ) : (
                    <Hammer size={13} />
                  )}
                  Compile project
                </button>
              </fieldset>

              <fieldset>
                <legend>Executar macro</legend>
                {macros.length === 0 ? (
                  <p className="run-help">
                    Não há procedimentos públicos sem parâmetros em módulos standard.
                  </p>
                ) : (
                  <>
                    <label className="run-label" htmlFor="run-macro">
                      Macro
                    </label>
                    <select
                      id="run-macro"
                      className="run-select"
                      value={selected}
                      onChange={(event) => setSelected(event.target.value)}
                      disabled={Boolean(running)}
                    >
                      {macros.map((macro) => (
                        <option key={macro.qualified} value={macro.qualified}>
                          {macro.qualified} — {macro.signature}
                        </option>
                      ))}
                    </select>
                    <p className="run-help">
                      A macro corre numa instância invisível do Excel. O livro é fechado sem guardar
                      alterações no fim. Caixas de diálogo (MsgBox/InputBox) podem bloquear; o
                      processo é terminado após 60 segundos.
                    </p>
                    <button
                      className="btn primary"
                      disabled={!canRun}
                      onClick={() => void execute('run')}
                    >
                      {running === 'run' ? (
                        <Loader2 size={13} className="spin" />
                      ) : (
                        <Play size={13} />
                      )}
                      Run macro
                    </button>
                  </>
                )}
              </fieldset>

              {blocked ? (
                <div className="run-banner warning">
                  <AlertTriangle size={14} />
                  <span>
                    Existem {props.blockingErrors} erro(s) de análise. Corrija-os antes de compilar
                    ou executar para evitar uma caixa modal do VBE.
                  </span>
                </div>
              ) : null}

              {result ? (
                <div className={`run-banner ${result.ok ? 'success' : 'danger'}`}>
                  {result.ok ? <CheckCircle2 size={14} /> : <AlertTriangle size={14} />}
                  <span>
                    {result.message} <span className="run-meta">{result.durationMs} ms</span>
                  </span>
                </div>
              ) : null}
            </>
          ) : (
            <div className="run-banner warning">
              <AlertTriangle size={14} />
              <span>
                A execução usa automação COM. Instale o Microsoft Excel no Windows e active
                <strong> Trust access to the VBA project object model</strong> no Centro de
                Confiança.
              </span>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
