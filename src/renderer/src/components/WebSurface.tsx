import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Braces,
  Play,
  RefreshCw,
  Save,
  ShieldCheck,
  TerminalSquare,
  TriangleAlert
} from 'lucide-react'

type SurfaceFileId = 'html' | 'css' | 'js'

interface SurfaceFile {
  id: SurfaceFileId
  label: string
  content: string
}

interface SurfaceRunResult {
  ok: boolean
  host: 'preview' | 'excel'
  message: string
}

interface WebSurfaceProps {
  modules: Array<{ name: string; content: string; kind?: string }>
  onRunMacro?: (macro: string) => Promise<{ ok: boolean; message: string }>
  onLog?: (line: string) => void
}

const STORAGE_KEY = 'vbacode.web-surface.v1'
const HOST_KEY = 'vbacode.web-surface.host.v1'
const SPLIT_KEY = 'vbacode.web-surface.split.v1'

const DEFAULT_FILES: SurfaceFile[] = [
  {
    id: 'html',
    label: 'index.html',
    content: `<!doctype html>
<html lang="pt">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Painel de Cobranças</title>
</head>
<body>
  <header class="top">
    <div>
      <span class="eyebrow">WEB SURFACE</span>
      <h1>Painel de Cobranças</h1>
    </div>
    <span class="status"><i></i> offline first</span>
  </header>

  <main>
    <section class="hero">
      <p>Uma surface leve, versionada com o projeto VBA. Sem servidor, sem telemetria.</p>
      <button id="refresh">Executar atualização</button>
    </section>

    <section class="cards">
      <article><span>Recebido hoje</span><strong id="received">—</strong></article>
      <article><span>Em atraso</span><strong id="late">—</strong></article>
      <article><span>Clientes ativos</span><strong id="clients">—</strong></article>
    </section>

    <table>
      <thead><tr><th>Cliente</th><th>Estado</th><th>Valor</th></tr></thead>
      <tbody id="rows"></tbody>
    </table>
  </main>
</body>
</html>`
  },
  {
    id: 'css',
    label: 'surface.css',
    content: `:root { color-scheme: dark; font-family: "Segoe UI", system-ui, sans-serif; }
* { box-sizing: border-box; }
body { margin: 0; background: #0a0e0c; color: #e7efe9; }
.top { display: flex; align-items: center; justify-content: space-between; padding: 24px 28px; border-bottom: 1px solid rgba(255,255,255,.08); }
.eyebrow { color: #34c78d; font-size: 11px; letter-spacing: .18em; }
h1 { margin: 4px 0 0; font-size: 26px; font-weight: 600; }
.status { color: #9fb2a8; font-size: 12px; display: flex; align-items: center; gap: 8px; }
.status i { width: 7px; height: 7px; border-radius: 50%; background: #34c78d; box-shadow: 0 0 12px #34c78d; }
main { padding: 24px 28px 40px; max-width: 1040px; }
.hero { display: flex; align-items: flex-end; justify-content: space-between; gap: 24px; margin-bottom: 22px; }
.hero p { margin: 0; color: #9fb2a8; max-width: 560px; line-height: 1.55; }
button { border: 1px solid rgba(52,199,141,.45); background: #34c78d; color: #06120c; font-weight: 650; padding: 10px 16px; border-radius: 6px; cursor: pointer; }
button:hover { background: #45d79b; }
.cards { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; margin-bottom: 18px; }
.card, .cards article { background: #101613; border: 1px solid rgba(255,255,255,.07); border-radius: 8px; padding: 16px; }
.cards span { display: block; color: #7d8f86; font-size: 12px; margin-bottom: 8px; }
.cards strong { font-size: 24px; font-variant-numeric: tabular-nums; }
table { width: 100%; border-collapse: collapse; background: #101613; border: 1px solid rgba(255,255,255,.07); border-radius: 8px; overflow: hidden; }
th, td { text-align: left; padding: 11px 14px; border-bottom: 1px solid rgba(255,255,255,.06); font-size: 13px; }
th { color: #7d8f86; font-weight: 500; background: #141d18; }
tr:last-child td { border-bottom: 0; }
.toast { position: fixed; right: 18px; bottom: 18px; background: #141d18; border: 1px solid rgba(255,255,255,.12); color: #e7efe9; padding: 10px 14px; border-radius: 6px; font-size: 12px; max-width: 340px; }`
  },
  {
    id: 'js',
    label: 'surface.js',
    content: `const money = new Intl.NumberFormat('pt-PT', { style: 'currency', currency: 'EUR' });

// O contrato é injetado pelo host. Em preview, run() nunca finge execução.
const bridge = window.vbacode;

bridge.cell.set('A1', '1240.50');
bridge.cell.set('A2', '318.20');
bridge.cell.set('A3', '42');

document.querySelector('#received').textContent = money.format(Number(bridge.cell.get('A1')));
document.querySelector('#late').textContent = money.format(Number(bridge.cell.get('A2')));
document.querySelector('#clients').textContent = bridge.cell.get('A3');

const rows = [
  ['Norte & Cia', 'Recebido', '1240.50'],
  ['Atlântico SA', 'Em atraso', '318.20'],
  ['Ilha Verde', 'Recebido', '860.00']
];
document.querySelector('#rows').innerHTML = rows
  .map(([name, state, value]) => \`<tr><td>\${name}</td><td>\${state}</td><td>\${money.format(Number(value))}</td></tr>\`)
  .join('');

document.querySelector('#refresh').addEventListener('click', async () => {
  const macro = (bridge.macros && bridge.macros[0]) || 'AtualizarDashboard';
  bridge.toast('A invocar ' + macro + ' no host…');
  const result = await bridge.run(macro);
  bridge.toast(result.ok ? result.message : 'Preview isolado: ' + result.message);
});`
  }
]

function readFiles(): SurfaceFile[] {
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as Array<{
      id?: SurfaceFileId
      content?: string
    }> | null
    if (!Array.isArray(stored)) return DEFAULT_FILES
    return DEFAULT_FILES.map((file) => {
      const found = stored.find((item) => item.id === file.id)
      return typeof found?.content === 'string' ? { ...file, content: found.content } : file
    })
  } catch {
    return DEFAULT_FILES
  }
}

function escapeScript(source: string): string {
  return source.replace(/<\/script/gi, '<\\/script')
}

function buildDocument(files: SurfaceFile[], macros: string[] = []): string {
  const html = files.find((file) => file.id === 'html')?.content ?? ''
  const css = files.find((file) => file.id === 'css')?.content ?? ''
  const js = files.find((file) => file.id === 'js')?.content ?? ''

  const macroList = JSON.stringify(macros)
  const bridge = `<script nonce="vbacode-surface-v1">
(function () {
  var cells = { A1: '1240.50', A2: '318.20', A3: '42' };
  var macros = ${macroList};
  var logs = [];
  var listeners = {};
  var pending = {};
  var sequence = 0;

  function respond(id, result) {
    var resolve = pending[id];
    if (!resolve) return;
    delete pending[id];
    resolve(result);
  }

  window.addEventListener('message', function (event) {
    var data = event.data;
    if (!data || data.source !== 'vbacode-host' || data.type !== 'run-result') return;
    respond(String(data.requestId), data.result || {
      ok: false,
      host: 'preview',
      message: 'Resposta inválida do host.'
    });
  });

  window.vbacode = {
    version: '0.2',
    macros: macros,
    cell: {
      get: function (address) { return cells[String(address).toUpperCase()] || ''; },
      set: function (address, value) { cells[String(address).toUpperCase()] = String(value); }
    },
    run: function (macro) {
      var args = Array.prototype.slice.call(arguments, 1);
      var event = { macro: String(macro), args: args, at: Date.now() };
      (listeners.run || []).forEach(function (listener) { try { listener(event); } catch (_) {} });
      logs.push(event);
      var id = String(++sequence);
      return new Promise(function (resolve) {
        pending[id] = resolve;
        parent.postMessage({
          source: 'vbacode-surface',
          type: 'run',
          requestId: id,
          macro: String(macro),
          args: args
        }, '*');
        setTimeout(function () {
          respond(id, {
            ok: false,
            host: 'preview',
            macro: String(macro),
            message: 'o host não respondeu; execução simulada'
          });
        }, 15000);
      });
    },
    on: function (name, listener) {
      listeners[name] = listeners[name] || [];
      listeners[name].push(listener);
    },
    toast: function (message) {
      var element = document.createElement('div');
      element.className = 'toast';
      element.textContent = String(message);
      document.body.appendChild(element);
      setTimeout(function () { element.remove(); }, 4200);
    }
  };

  function reportError(message) {
    try {
      parent.postMessage({ source: 'vbacode-surface', type: 'error', message: String(message) }, '*');
    } catch (_) {}
    try { window.vbacode.toast('Erro na surface: ' + message); } catch (_) {}
  }

  window.addEventListener('error', function (event) {
    reportError(event.message || 'erro desconhecido');
  });
  window.addEventListener('unhandledrejection', function (event) {
    reportError((event.reason && event.reason.message) || 'promise rejeitada');
  });
})();
</script>`

  let doc = html.trim()
  if (!/<html/i.test(doc)) {
    doc = `<!doctype html><html lang="pt"><head><meta charset="utf-8"></head><body>${doc}</body></html>`
  }
  doc = /<\/head>/i.test(doc)
    ? doc.replace(/<\/head>/i, `${bridge}<style>${css}</style></head>`)
    : doc.replace(/<body[^>]*>/i, (match) => `${match}${bridge}<style>${css}</style>`)
  doc = /<\/body>/i.test(doc)
    ? doc.replace(
        /<\/body>/i,
        `<script nonce="vbacode-surface-v1">${escapeScript(js)}</script></body>`
      )
    : `${doc}<script nonce="vbacode-surface-v1">${escapeScript(js)}</script>`
  return doc
}

function publicProcedures(modules: WebSurfaceProps['modules']): string[] {
  const names = new Set<string>()
  const procedure =
    /^(?:(Public|Private|Friend)\s+)?(?:Static\s+)?(?:Sub|Function)\s+([A-Za-z_][A-Za-z0-9_]*)\s*(?:\(([^)]*)\))?\s*(?:As\s+[A-Za-z_][A-Za-z0-9_.]*)?\s*$/i
  for (const module of modules) {
    if (module.kind && module.kind !== 'module' && module.kind !== 'document') continue
    for (const rawLine of module.content.split(/\r?\n/)) {
      const line = rawLine.replace(/'[\s\S]*$/, '').trim()
      const match = procedure.exec(line)
      if (!match) continue
      const [, visibility, name, args] = match
      if (visibility && visibility.toLowerCase() !== 'public') continue
      const parameterList = (args ?? '').trim()
      if (parameterList.length > 0 && parameterList !== '_') continue
      if (name) names.add(name)
    }
  }
  return [...names].sort((a, b) => a.localeCompare(b))
}

function CodePane({
  file,
  onChange
}: {
  file: SurfaceFile
  onChange: (content: string) => void
}): React.JSX.Element {
  const gutterRef = useRef<HTMLDivElement>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const lines = file.content.split('\n').length

  const handleTab = (event: React.KeyboardEvent<HTMLTextAreaElement>): void => {
    if (event.key !== 'Tab') return
    event.preventDefault()
    const target = event.currentTarget
    const start = target.selectionStart
    const end = target.selectionEnd
    if (event.shiftKey) {
      const before = file.content.slice(0, start)
      const remove = before.endsWith('  ') ? 2 : before.endsWith(' ') ? 1 : 0
      if (remove === 0) return
      const next = file.content.slice(0, start - remove) + file.content.slice(end)
      onChange(next)
      window.requestAnimationFrame(() => {
        const textarea = textareaRef.current
        if (!textarea) return
        textarea.selectionStart = start - remove
        textarea.selectionEnd = Math.max(start - remove, end - remove)
      })
      return
    }
    const next = `${file.content.slice(0, start)}  ${file.content.slice(end)}`
    onChange(next)
    window.requestAnimationFrame(() => {
      const textarea = textareaRef.current
      if (!textarea) return
      textarea.selectionStart = start + 2
      textarea.selectionEnd = end + 2
    })
  }

  return (
    <div className="web-code-wrap">
      <div className="web-gutter" ref={gutterRef} aria-hidden="true">
        {Array.from({ length: lines }, (_, index) => (
          <div key={index}>{index + 1}</div>
        ))}
      </div>
      <textarea
        ref={textareaRef}
        className="web-code"
        spellCheck={false}
        value={file.content}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={handleTab}
        onScroll={(event) => {
          if (gutterRef.current) gutterRef.current.scrollTop = event.currentTarget.scrollTop
        }}
      />
    </div>
  )
}

export function WebSurface({ modules, onRunMacro, onLog }: WebSurfaceProps): React.JSX.Element {
  const [files, setFiles] = useState<SurfaceFile[]>(readFiles)
  const [active, setActive] = useState<SurfaceFileId>('html')
  const [preview, setPreview] = useState(() =>
    buildDocument(readFiles(), publicProcedures(modules))
  )
  const [dirty, setDirty] = useState(false)
  const [exported, setExported] = useState<string | null>(null)
  const [hostArmed, setHostArmed] = useState(() => localStorage.getItem(HOST_KEY) === '1')
  const [previewError, setPreviewError] = useState<string | null>(null)
  const [split, setSplit] = useState(() => {
    const stored = Number(localStorage.getItem(SPLIT_KEY))
    return Number.isFinite(stored) && stored >= 28 && stored <= 72 ? stored : 50
  })
  const [resizing, setResizing] = useState(false)
  const iframeRef = useRef<HTMLIFrameElement>(null)
  const splitRef = useRef<HTMLDivElement>(null)
  const resizingRef = useRef(false)
  const onRunMacroRef = useRef(onRunMacro)
  const proceduresRef = useRef<string[]>([])
  const onLogRef = useRef(onLog)

  const activeFile = files.find((file) => file.id === active) ?? files[0]
  const procedures = useMemo(() => publicProcedures(modules), [modules])

  useEffect(() => {
    onRunMacroRef.current = onRunMacro
    proceduresRef.current = procedures
    onLogRef.current = onLog
  }, [onLog, onRunMacro, procedures])

  useEffect(() => {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify(files.map(({ id, content }) => ({ id, content })))
    )
  }, [files])

  useEffect(() => {
    localStorage.setItem(HOST_KEY, hostArmed ? '1' : '0')
  }, [hostArmed])

  useEffect(() => {
    localStorage.setItem(SPLIT_KEY, String(split))
  }, [split])

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setPreview(buildDocument(files, procedures))
      setDirty(false)
    }, 450)
    return () => window.clearTimeout(timer)
  }, [files, procedures])

  useEffect(() => {
    const onMessage = async (event: MessageEvent): Promise<void> => {
      const source = iframeRef.current?.contentWindow
      if (!source || event.source !== source) return
      const data = event.data as {
        source?: string
        type?: string
        requestId?: string
        macro?: string
        message?: string
      } | null
      if (!data || data.source !== 'vbacode-surface') return
      if (data.type === 'error') {
        setPreviewError(String(data.message ?? 'erro desconhecido'))
        return
      }
      if (data.type !== 'run' || !data.requestId) return

      const requestId = String(data.requestId)
      const macro = String(data.macro ?? '')
      const reply = (result: SurfaceRunResult): void => {
        source.postMessage({ source: 'vbacode-host', type: 'run-result', requestId, result }, '*')
      }

      if (!hostArmed || !onRunMacroRef.current) {
        reply({
          ok: false,
          host: 'preview',
          message: `preview isolado: ${macro || 'macro'} não foi executada`
        })
        return
      }
      if (!proceduresRef.current.includes(macro)) {
        reply({
          ok: false,
          host: 'preview',
          message: `macro pública não encontrada: ${macro || '(vazio)'}`
        })
        return
      }
      const allowed = window.confirm(
        `A Web Surface pediu para executar a macro "${macro}" no Excel.\n\n` +
          'Isto vai correr código VBA real. Continuar?'
      )
      if (!allowed) {
        reply({ ok: false, host: 'preview', message: 'execução cancelada pelo utilizador' })
        return
      }
      setPreviewError(null)
      const started = Date.now()
      const result = await onRunMacroRef.current(macro)
      onLogRef.current?.(`[Web Surface] ${macro} · ${result.message} (${Date.now() - started} ms)`)
      reply({ ok: result.ok, host: 'excel', message: result.message })
    }

    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [hostArmed])

  const updateActive = (content: string): void => {
    setFiles((current) => current.map((file) => (file.id === active ? { ...file, content } : file)))
    setDirty(true)
    setPreviewError(null)
  }

  const resizeSplit = (clientX: number): void => {
    const bounds = splitRef.current?.getBoundingClientRect()
    if (!bounds || bounds.width <= 0) return
    const next = Math.min(72, Math.max(28, ((clientX - bounds.left) / bounds.width) * 100))
    setSplit(Math.round(next))
  }

  const exportHtml = async (): Promise<void> => {
    const path = await window.api.modules.export({
      fileName: 'surface.html',
      text: buildDocument(files, procedures),
      title: 'Exportar Web Surface',
      filterName: 'HTML'
    })
    if (path) setExported(path)
  }

  const copyContract = async (): Promise<void> => {
    const contract = `// vbacode web host contract (v0.2)
interface VbaCodeHost {
  readonly version: string
  readonly macros: Array<${procedures.length > 0 ? procedures.map((name) => `'${name}'`).join(' | ') : 'string'}>
  cell: {
    get(address: string): string
    set(address: string, value: string): void
  }
  run(macro: ${procedures.length > 0 ? procedures.map((name) => `'${name}'`).join(' | ') : 'string'}, ...args: unknown[]): Promise<{
    ok: boolean
    host: 'preview' | 'excel'
    message: string
  }>
  on(event: 'run', listener: (event: { macro: string; args: unknown[]; at: number }) => void): void
  toast(message: string): void
}`
    try {
      await window.api.app.copyText(contract)
      setExported('Contrato v0.2 copiado para a área de transferência.')
    } catch {
      setExported('Não foi possível copiar o contrato.')
    }
  }

  return (
    <div className="web-surface">
      <div className="web-surface-toolbar">
        <div className="web-surface-title">
          <Braces size={16} />
          <strong>Web Surface</strong>
          <span>host contract v0.2</span>
        </div>
        <div className="web-surface-actions">
          <span className={`web-surface-state ${dirty ? 'dirty' : ''}`}>
            {dirty ? 'a compilar…' : 'preview actualizado'}
          </span>
          <button
            className={`web-tool-button ${hostArmed ? 'armed' : ''}`}
            onClick={() => {
              setHostArmed((current) => !current)
              setPreviewError(null)
            }}
            title={
              hostArmed
                ? 'Macros reais armadas; cada chamada pede confirmação'
                : 'Executar macros reais a partir da surface'
            }
          >
            <ShieldCheck size={14} /> Macros {hostArmed ? 'ON' : 'OFF'}
          </button>
          <button
            className="web-tool-button"
            onClick={() => void copyContract()}
            title="Copiar contrato TypeScript"
          >
            <TerminalSquare size={14} /> Contrato
          </button>
          <button
            className="web-tool-button"
            onClick={() => {
              setPreview(buildDocument(files, procedures))
              setPreviewError(null)
            }}
            title="Actualizar preview"
          >
            <RefreshCw size={14} /> Preview
          </button>
          <button
            className="web-tool-button primary"
            onClick={() => void exportHtml()}
            title="Exportar HTML"
          >
            <Save size={14} /> Exportar
          </button>
        </div>
      </div>

      <div className="web-surface-meta">
        <div className="web-files">
          {files.map((file) => (
            <button
              key={file.id}
              className={`web-file ${file.id === active ? 'active' : ''}`}
              onClick={() => setActive(file.id)}
            >
              {file.label}
            </button>
          ))}
        </div>
        <div className="web-contract-count">
          {procedures.length > 0
            ? `${procedures.length} procedimentos no contrato`
            : 'sem projecto aberto — contrato livre'}
        </div>
      </div>

      {previewError ? (
        <button className="web-surface-error" onClick={() => setPreviewError(null)}>
          <TriangleAlert size={14} />
          <span>{previewError}</span>
          <span className="web-surface-error-close">fechar</span>
        </button>
      ) : null}

      <div
        className={`web-surface-body ${resizing ? 'resizing' : ''}`}
        ref={splitRef}
        style={{ '--web-split': `${split}%` } as unknown as React.CSSProperties}
      >
        <section className="web-code-panel">
          <div className="web-panel-head">
            <span>{activeFile.label}</span>
            <span className="web-panel-hint">Tab = 2 espaços · offline</span>
          </div>
          <CodePane file={activeFile} onChange={updateActive} />
        </section>

        <div
          className="web-surface-split"
          role="separator"
          aria-orientation="vertical"
          aria-label="Redimensionar código e preview"
          onPointerDown={(event) => {
            event.currentTarget.setPointerCapture(event.pointerId)
            resizingRef.current = true
            setResizing(true)
          }}
          onPointerMove={(event) => {
            if (resizingRef.current) resizeSplit(event.clientX)
          }}
          onPointerUp={(event) => {
            event.currentTarget.releasePointerCapture(event.pointerId)
            resizingRef.current = false
            setResizing(false)
          }}
        />

        <section className="web-preview-panel">
          <div className="web-panel-head">
            <span>preview isolado</span>
            <span className="web-panel-hint">sandbox · sem rede</span>
          </div>
          <iframe
            ref={iframeRef}
            className="web-preview"
            title="Web Surface preview"
            sandbox="allow-scripts"
            srcDoc={preview}
          />
        </section>
      </div>

      <footer className="web-surface-footer">
        <span className={hostArmed ? 'armed' : ''}>
          <Play size={13} />
          {hostArmed
            ? 'Macros armadas: cada run() pede confirmação e grava o projecto antes de executar.'
            : 'Preview isolado. Ligue Macros ON para executar VBA real com confirmação.'}
        </span>
        <span className="web-exported">{exported}</span>
      </footer>
    </div>
  )
}
