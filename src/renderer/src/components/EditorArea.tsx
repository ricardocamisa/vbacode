import { useEffect, useRef } from 'react'
import { Box, Braces, FileCode2, FileSpreadsheet, FolderOpen, PanelTop, X } from 'lucide-react'
import type { AppSettings } from '../../../shared/api'
import type { Diagnostic } from '../../../core/vba/analysis/diagnostics'
import type { ModuleKind, VbaModule, VbaProject } from '../../../core/vba/model'
import { moduleDisplayName } from '../lib/moduleName'
import {
  applyMonacoTheme,
  monaco,
  moduleUri,
  setInlineAiState,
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
  aiReady: boolean
  onSelect: (id: string) => void
  onCloseTab: (id: string) => void
  onChange: (id: string, content: string) => void
  onCursor: (line: number, column: number) => void
  onOpenProject: () => void
  onCreate: (kind: ModuleKind) => void
  onQuickOpen: () => void
}

const KIND_ICON: Record<ModuleKind, React.JSX.Element> = {
  document: <FileSpreadsheet size={13} />,
  form: <PanelTop size={13} />,
  class: <Box size={13} />,
  module: <FileCode2 size={13} />,
  ribbon: <Braces size={13} />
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
    setInlineAiState({ enabled: props.settings.ai.inlineSuggestions, ready: props.aiReady })
  }, [props.settings.ai.inlineSuggestions, props.aiReady])

  useEffect(() => {
    if (!hostRef.current) return
    const editor = monaco.editor.create(hostRef.current, {
      model: null,
      theme: 'vba-dark',
      fontFamily: "'JetBrains Mono', 'Cascadia Code', Consolas, monospace",
      fontSize: props.settings.fontSize,
      lineHeight: Math.round(props.settings.fontSize * 1.5),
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
      padding: { top: 4, bottom: 24 },
      folding: true,
      foldingHighlight: true,
      showFoldingControls: 'mouseover',
      bracketPairColorization: { enabled: true },
      guides: { indentation: true, bracketPairs: false },
      stickyScroll: { enabled: false },
      suggest: { showWords: false, preview: true },
      inlineSuggest: { enabled: true, showToolbar: 'onHover' },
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
    const handle = (event: Event): void => {
      const command = (event as CustomEvent<string>).detail
      const editor = editorRef.current
      if (!editor) return
      if (command === 'undo') editor.trigger('menu', 'undo', null)
      else if (command === 'redo') editor.trigger('menu', 'redo', null)
      else if (command === 'selectAll') {
        const model = editor.getModel()
        if (model) editor.setSelection(model.getFullModelRange())
        editor.focus()
      }
    }
    window.addEventListener('vbacode:editor-command', handle)
    return () => window.removeEventListener('vbacode:editor-command', handle)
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
      lineHeight: Math.round(props.settings.fontSize * 1.5),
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
              onAuxClick={(event) => {
                if (event.button === 1) {
                  event.preventDefault()
                  props.onCloseTab(module.id)
                }
              }}
              role="tab"
              tabIndex={0}
              onKeyDown={(event) => {
                if (event.key === 'Enter') props.onSelect(module.id)
              }}
            >
              <span className={`file-icon ${module.kind}`}>{KIND_ICON[module.kind]}</span>
              <span className="tab-name">{moduleDisplayName(module)}</span>
              {props.dirty.has(module.id) ? (
                <span className="dot" title="Alterações por guardar" />
              ) : null}
              <span
                className="close"
                role="button"
                tabIndex={0}
                title="Fechar aba"
                aria-label={`Fechar ${moduleDisplayName(module)}`}
                onClick={(event) => {
                  event.stopPropagation()
                  props.onCloseTab(module.id)
                }}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault()
                    event.stopPropagation()
                    props.onCloseTab(module.id)
                  }
                }}
              >
                <X size={12} />
              </span>
            </div>
          ))}
        </div>
      ) : null}
      <div className={`form-banner ${activeModule?.kind === 'form' ? 'visible' : ''}`}>
        {activeModule?.kind === 'form' ? (
          <>
            <span className="form-banner-label">FORM DESIGNER</span>
            <span className="form-banner-title">
              {activeModule.form?.caption || activeModule.name}
            </span>
            {activeModule.form ? (
              <span className="form-banner-meta">
                {Math.round(activeModule.form.width / 20)} ×{' '}
                {Math.round(activeModule.form.height / 20)} pt · binary designer preserved
              </span>
            ) : (
              <span className="form-banner-meta">designer metadata unavailable</span>
            )}
          </>
        ) : null}
      </div>
      <div className="editor-host" ref={hostRef}>
        {!props.project || !activeModule ? (
          !props.project ? (
            <div className="empty-state launch-state">
              <div className="launch-wordmark">VBACODE</div>
              <p>Open a VBA project to start editing your code intelligently and integrated.</p>
              <button className="btn primary launch-button" onClick={props.onOpenProject}>
                <FolderOpen size={14} /> Select Excel Project
              </button>
              <span className="hint">Ctrl+O open · Ctrl+S save · Ctrl+P find module</span>
            </div>
          ) : (
            <div className="empty-state start-state">
              <h2>Start Coding</h2>
              <p>
                Select a file from the sidebar explorer or create a new component for your project.
              </p>
              <div className="component-cards">
                {(
                  [
                    ['module', 'Module', 'NEW .BAS FILE', <FileCode2 key="module" size={18} />],
                    ['class', 'Class', 'NEW .CLS FILE', <Box key="class" size={18} />],
                    ['form', 'Form', 'NEW .FRM FILE', <PanelTop key="form" size={18} />]
                  ] as Array<[ModuleKind, string, string, React.JSX.Element]>
                ).map(([kind, title, subtitle, icon]) => (
                  <button
                    className="component-card"
                    key={kind}
                    onClick={() => props.onCreate(kind)}
                    title={`Create ${title.toLowerCase()}`}
                  >
                    <span className="component-card-icon">{icon}</span>
                    <strong>{title}</strong>
                    <span>{subtitle}</span>
                  </button>
                ))}
              </div>
            </div>
          )
        ) : null}
      </div>
    </section>
  )
}
