import { useEffect, useMemo, useRef, useState } from 'react'
import { Braces, ExternalLink, Play, RefreshCw, Save, TerminalSquare } from 'lucide-react'

type SurfaceFileId = 'html' | 'css' | 'js'

interface SurfaceFile {
  id: SurfaceFileId
  label: string
  content: string
}

interface WebSurfaceProps {
  modules: Array<{ name: string; content: string }>
}

const STORAGE_KEY = 'vbacode.web-surface.v1'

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
  bridge.toast('A invocar AtualizarDashboard no host…');
  const result = await bridge.run('AtualizarDashboard');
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

function buildDocument(files: SurfaceFile[]): string {
  const html = files.find((file) => file.id === 'html')?.content ?? ''
  const css = files.find((file) => file.id === 'css')?.content ?? ''
  const js = files.find((file) => file.id === 'js')?.content ?? ''

  const bridge = `<script nonce="vbacode-surface-v1">
(function () {
  var cells = { A1: '1240.50', A2: '318.20', A3: '42' };
  var logs = [];
  var listeners = {};
  window.vbacode = {
    version: '0.1-preview',
    cell: {
      get: function (address) { return cells[String(address).toUpperCase()] || ''; },
      set: function (address, value) { cells[String(address).toUpperCase()] = String(value); }
    },
    run: function (macro) {
      var args = Array.prototype.slice.call(arguments, 1);
      var event = { macro: String(macro), args: args, at: Date.now() };
      (listeners.run || []).forEach(function (listener) { try { listener(event); } catch (_) {} });
      logs.push(event);
      return Promise.resolve({
        ok: false,
        host: 'preview',
        macro: String(macro),
        message: 'execução simulada; abra no host Excel para executar ' + macro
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
  window.addEventListener('error', function (event) {
    window.vbacode.toast('Erro na surface: ' + (event.message || 'desconhecido'));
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
  const pattern = /^\s*(?:Public\s+)?(?:Sub|Function)\s+([A-Za-z_][A-Za-z0-9_]*)/gim
  for (const module of modules) {
    for (const match of module.content.matchAll(pattern)) {
      if (match[1]) names.add(match[1])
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
  const lines = file.content.split('\n').length
  return (
    <div className="web-code-wrap">
      <div className="web-gutter" ref={gutterRef} aria-hidden="true">
        {Array.from({ length: lines }, (_, index) => (
          <div key={index}>{index + 1}</div>
        ))}
      </div>
      <textarea
        className="web-code"
        spellCheck={false}
        value={file.content}
        onChange={(event) => onChange(event.target.value)}
        onScroll={(event) => {
          if (gutterRef.current) gutterRef.current.scrollTop = event.currentTarget.scrollTop
        }}
      />
    </div>
  )
}

export function WebSurface({ modules }: WebSurfaceProps): React.JSX.Element {
  const [files, setFiles] = useState<SurfaceFile[]>(readFiles)
  const [active, setActive] = useState<SurfaceFileId>('html')
  const [preview, setPreview] = useState(() => buildDocument(readFiles()))
  const [dirty, setDirty] = useState(false)
  const [exported, setExported] = useState<string | null>(null)

  const activeFile = files.find((file) => file.id === active) ?? files[0]
  const procedures = useMemo(() => publicProcedures(modules), [modules])

  useEffect(() => {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify(files.map(({ id, content }) => ({ id, content })))
    )
  }, [files])

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setPreview(buildDocument(files))
      setDirty(false)
    }, 450)
    return () => window.clearTimeout(timer)
  }, [files])

  const updateActive = (content: string): void => {
    setFiles((current) => current.map((file) => (file.id === active ? { ...file, content } : file)))
    setDirty(true)
  }

  const exportHtml = async (): Promise<void> => {
    const path = await window.api.modules.export({
      fileName: 'surface.html',
      text: buildDocument(files),
      title: 'Exportar Web Surface',
      filterName: 'HTML'
    })
    if (path) setExported(path)
  }

  const copyContract = async (): Promise<void> => {
    const contract = `// vbacode web host contract (v0.1)
interface VbaCodeHost {
  readonly version: string
  cell: {
    get(address: string): string
    set(address: string, value: string): void
  }
  run(macro: ${procedures.length > 0 ? procedures.map((name) => `'${name}'`).join(' | ') : 'string'}, ...args: unknown[]): Promise<{
    ok: boolean
    host: 'preview' | 'excel'
    message?: string
  }>
  on(event: 'run', listener: (event: { macro: string; args: unknown[]; at: number }) => void): void
  toast(message: string): void
}`
    try {
      await window.api.app.copyText(contract)
      setExported('Contrato copiado para a área de transferência.')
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
          <span>host contract v0.1</span>
        </div>
        <div className="web-surface-actions">
          <span className={`web-surface-state ${dirty ? 'dirty' : ''}`}>
            {dirty ? 'a compilar…' : 'preview actualizado'}
          </span>
          <button
            className="web-tool-button"
            onClick={() => void copyContract()}
            title="Copiar contrato TypeScript"
          >
            <TerminalSquare size={14} /> Contrato
          </button>
          <button
            className="web-tool-button"
            onClick={() => setPreview(buildDocument(files))}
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
          <button
            className="web-tool-button"
            onClick={() => setExported('Abra o Excel e execute o host para usar run() a sério.')}
            title="Abrir no host"
          >
            <ExternalLink size={14} /> Host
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

      <div className="web-surface-body">
        <section className="web-code-panel">
          <div className="web-panel-head">
            <span>{activeFile.label}</span>
            <span className="web-panel-hint">UTF-8 · offline</span>
          </div>
          <CodePane file={activeFile} onChange={updateActive} />
        </section>

        <section className="web-preview-panel">
          <div className="web-panel-head">
            <span>preview isolado</span>
            <span className="web-panel-hint">sandbox · sem rede</span>
          </div>
          <iframe
            className="web-preview"
            title="Web Surface preview"
            sandbox="allow-scripts"
            srcDoc={preview}
          />
        </section>
      </div>

      <footer className="web-surface-footer">
        <span>
          <Play size={13} /> O preview não executa macros. No Excel, vbacode.run() liga ao VBE real.
        </span>
        <span className="web-exported">{exported}</span>
      </footer>
    </div>
  )
}
