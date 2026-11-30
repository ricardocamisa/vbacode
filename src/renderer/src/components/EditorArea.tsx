import { useEffect, useRef } from 'react'
import { FileCode2, FolderOpen, Upload, X } from 'lucide-react'
import type { AppSettings } from '../../../shared/api'
import type { Diagnostic } from '../../../core/vba/analysis/diagnostics'
import type { VbaModule, VbaProject } from '../../../core/vba/model'
import {
  applyMonacoTheme,
  monaco,
  moduleUri,
  setModuleContext,
  VBA_LANGUAGE_ID
} from '../lib/monaco'

const SEVERITY: Record<Diagnostic['severity'], monaco.MarkerSeverity> = {
  error: monaco.MarkerSeverity.Error,
  warning: monaco.MarkerSeverity.Warning,
  info: monaco.MarkerSeverity.Info,
  hint: monaco.MarkerSeverity.Hint
}

interface EditorAreaProps {
  project: VbaProject | null
  activeId: string | null
  openIds: string[]
  dirty: Set<string>
  diagnostics: Map<string, Diagnostic[]>
  reveal: { moduleId: string; line: number; column: number; nonce: number } | null
  settings: AppSettings
  onSelect: (id: string) => void
  onCloseTab: (id: string) => void
  onChange: (id: string, content: string) => void
  onCursor: (line: number, column: number) => void
  onOpenProject: () => void
  onImport: () => void
  onQuickOpen: () => void
}

function moduleIdFromModel(model: monaco.editor.ITextModel): string {
  return decodeURIComponent(model.uri.path.replace(/^\//, ''))
}

export function EditorArea(props: EditorAreaProps): React.JSX.Element {
  const hostRef = useRef<HTMLDivElement>(null)
  const editorRef = useRef<monaco.editor.IStandaloneCodeEditor | null>(null)
  const modelsRef = useRef(new Map<string, monaco.editor.ITextModel>())
  const viewStatesRef = useRef(new Map<string, monaco.editor.ICodeEditorViewState | null>())
  const applyingRef = useRef(false)
  const propsRef = useRef(props)

  const activeModule = props.project?.modules.find((module) => module.id === props.activeId) ?? null

  useEffect(() => {
    propsRef.current = props
  }, [props])

  useEffect(() => {
    if (!hostRef.current) return
    const editor = monaco.editor.create(hostRef.current, {
      model: null,
      theme: 'vba-dark',
      fontFamily: "'JetBrains Mono', 'Cascadia Code', Consolas, monospace",
      fontSize: props.settings.fontSize,
      lineHeight: Math.round(props.settings.fontSize * 1.6),
      minimap: { enabled: props.settings.minimap, scale: 1 },
      wordWrap: props.settings.wordWrap ? 'on' : 'off',
      tabSize: 4,
      insertSpaces: true,
      detectIndentation: false,
      renderWhitespace: 'selection',
      renderLineHighlight: 'all',
      smoothScrolling: true,
      cursorBlinking: 'smooth',
      scrollBeyondLastLine: false,
      automaticLayout: true,
      padding: { top: 10, bottom: 24 },
      folding: true,
      foldingHighlight: true,
      showFoldingControls: 'mouseover',
      bracketPairColorization: { enabled: true },
      guides: { indentation: true, bracketPairs: false },
      stickyScroll: { enabled: false },
      suggest: { showWords: false, preview: true },
      quickSuggestions: { other: true, comments: false, strings: false },
      formatOnPaste: false,
      formatOnType: false,
      unicodeHighlight: { ambiguousCharacters: false },
      fixedOverflowWidgets: true,
      contextmenu: true
    })
    editorRef.current = editor

    editor.onDidChangeModelContent(() => {
      const model = editor.getModel()
      if (!model || applyingRef.current) return
      const id = moduleIdFromModel(model)
      propsRef.current.onChange(id, model.getValue())
    })

    editor.onDidChangeCursorPosition((event) => {
      propsRef.current.onCursor(event.position.lineNumber, event.position.column)
    })

    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyP, () =>
      propsRef.current.onQuickOpen()
    )

    const models = modelsRef.current
    return () => {
      editor.dispose()
      for (const model of models.values()) model.dispose()
      models.clear()
      editorRef.current = null
    }
    // Editor is created once; option changes are applied by a separate effect.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const modules = props.project?.modules ?? []
    const models = modelsRef.current
    const live = new Set(modules.map((module) => module.id))
    for (const [id, model] of models) {
      if (!live.has(id)) {
        if (editorRef.current?.getModel() === model) editorRef.current.setModel(null)
        model.dispose()
        models.delete(id)
      }
    }
    for (const module of modules) {
      let model = models.get(module.id)
      if (!model) {
        model = monaco.editor.createModel(module.content, VBA_LANGUAGE_ID, moduleUri(module.id))
        models.set(module.id, model)
      } else if (model.getValue() !== module.content) {
        applyingRef.current = true
        model.setValue(module.content)
        applyingRef.current = false
      }
    }
    setModuleContext(
      modules.map((module) => ({
        id: module.id,
        name: module.name,
        content: module.content,
        kind: module.kind
      }))
    )
    const editor = editorRef.current
    if (!editor) return
    if (!props.activeId) {
      editor.setModel(null)
      return
    }
    const target = models.get(props.activeId)
    if (target && editor.getModel() !== target) {
      const previous = editor.getModel()
      if (previous) viewStatesRef.current.set(moduleIdFromModel(previous), editor.saveViewState())
      editor.setModel(target)
      const state = viewStatesRef.current.get(props.activeId)
      if (state) editor.restoreViewState(state)
      editor.focus()
    }
  }, [props.project, props.activeId])

  useEffect(() => {
    const editor = editorRef.current
    if (!editor) return
    editor.updateOptions({
      fontSize: props.settings.fontSize,
      lineHeight: Math.round(props.settings.fontSize * 1.6),
      minimap: { enabled: props.settings.minimap, scale: 1 },
      wordWrap: props.settings.wordWrap ? 'on' : 'off'
    })
    applyMonacoTheme(props.settings.theme === 'light' ? 'light' : 'dark')
  }, [
    props.settings.fontSize,
    props.settings.minimap,
    props.settings.wordWrap,
    props.settings.theme
  ])

  useEffect(() => {
    for (const [id, model] of modelsRef.current) {
      const list = props.diagnostics.get(id) ?? []
      monaco.editor.setModelMarkers(
        model,
        'vba-analyser',
        list.map((diagnostic) => ({
          severity: SEVERITY[diagnostic.severity],
          startLineNumber: diagnostic.range.start.line,
          startColumn: diagnostic.range.start.column,
          endLineNumber: Math.max(diagnostic.range.end.line, diagnostic.range.start.line),
          endColumn: Math.max(diagnostic.range.end.column, diagnostic.range.start.column + 1),
          message: diagnostic.detail
            ? `${diagnostic.message}\n${diagnostic.detail}`
            : diagnostic.message,
          code: diagnostic.code,
          source: diagnostic.source
        }))
      )
    }
  }, [props.diagnostics, props.project])

  useEffect(() => {
    if (!props.reveal) return
    const model = modelsRef.current.get(props.reveal.moduleId)
    const editor = editorRef.current
    if (!model || !editor) return
    if (editor.getModel() !== model) editor.setModel(model)
    editor.setPosition({ lineNumber: props.reveal.line, column: props.reveal.column })
    editor.revealLineInCenter(props.reveal.line)
    editor.focus()
  }, [props.reveal])

  useEffect(() => {
    const model = props.activeId ? modelsRef.current.get(props.activeId) : null
    if (!model || !activeModule) return
    if (model.getValue() === activeModule.content) return
    applyingRef.current = true
    model.pushEditOperations(
      [],
      [{ range: model.getFullModelRange(), text: activeModule.content }],
      () => null
    )
    applyingRef.current = false
  }, [activeModule, props.activeId])

  const tabModules = props.openIds
    .map((id) => props.project?.modules.find((module) => module.id === id))
    .filter((module): module is VbaModule => module !== undefined)

  return (
    <section className="editor-pane">
      {tabModules.length > 0 ? (
        <div className="tabs">
          {tabModules.map((module) => (
            <div
              key={module.id}
              className={`tab ${props.activeId === module.id ? 'active' : ''}`}
              onClick={() => props.onSelect(module.id)}
              role="tab"
              tabIndex={0}
              onKeyDown={(event) => {
                if (event.key === 'Enter') props.onSelect(module.id)
              }}
            >
              {props.dirty.has(module.id) ? <span className="dot" /> : null}
              <span>{module.name}</span>
              <span
                className="close"
                role="button"
                tabIndex={0}
                title="Fechar separador"
                onClick={(event) => {
                  event.stopPropagation()
                  props.onCloseTab(module.id)
                }}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') props.onCloseTab(module.id)
                }}
              >
                <X size={12} />
              </span>
            </div>
          ))}
        </div>
      ) : null}
      <div className="editor-host" ref={hostRef}>
        {!props.project || !activeModule ? (
          <div className="empty-state">
            <FileCode2 size={38} style={{ color: 'var(--primary)' }} />
            <h2>
              {props.project ? 'Escolha um módulo' : 'Editor VBA profissional, offline e privado'}
            </h2>
            <p>
              {props.project
                ? 'Abra um módulo no explorador para começar a editar. A análise estática corre localmente.'
                : 'Abra um ficheiro .xlsm/.xlam/.xls com VBA. Edite módulos, analise o código, navegue entre procedimentos e exporte .bas/.cls/.frm. Nada é enviado para a nuvem.'}
            </p>
            <div className="actions">
              <button className="btn primary" onClick={props.onOpenProject}>
                <FolderOpen size={14} /> Abrir projecto
              </button>
              {props.project ? (
                <button className="btn" onClick={props.onImport}>
                  <Upload size={14} /> Importar módulo
                </button>
              ) : null}
            </div>
            <span className="hint">
              Ctrl+O abrir · Ctrl+S guardar · Ctrl+P ir para módulo · Shift+Alt+F formatar
            </span>
          </div>
        ) : null}
      </div>
    </section>
  )
}
