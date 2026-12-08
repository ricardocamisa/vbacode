import { lazy, Suspense, useEffect, useState } from 'react'
import {
  FolderOpen,
  Save,
  Download,
  X,
  DoorClosed,
  RotateCcw,
  History,
  ExternalLink
} from 'lucide-react'
import { ActivityBar, Titlebar, type ShellView } from './components/Chrome'
import { ProjectTree } from './components/ProjectTree'
import { ProblemsPanel } from './components/ProblemsPanel'
import { AiPanel } from './components/AiPanel'
import { SettingsDialog } from './components/SettingsDialog'
import { QuickOpen } from './components/QuickOpen'
import { CommandPalette, type CommandAction } from './components/CommandPalette'
import { RunDialog } from './components/RunDialog'
import { RibbonDesigner } from './components/RibbonDesigner'
import { LibraryPanel } from './components/LibraryPanel'
import { WebSurface, type WebContextFile } from './components/WebSurface'
import { ExtensionsPanel } from './components/ExtensionsPanel'
import { GitHubPanel } from './components/GitHubPanel'
import { Welcome } from './components/Welcome'
import { StatusBar } from './components/StatusBar'
import { Splitter } from './components/Splitter'
import { ProjectHealthDialog } from './components/ProjectHealthDialog'
import { ProjectProvider, useProject, useProjectState } from './hooks/useProject'
import { SettingsProvider, useSettings, useSettingsState } from './hooks/useSettings'
import { I18nProvider, useI18n } from './i18n'
import type { BackupInfo, InstalledExtension, RecentProject } from '../../shared/api'
import { exportModuleText, moduleFileName } from '../../core/vba/project'
import { applyTemplatePlaceholders, type LibraryEntry } from '../../core/vba/library'

const EditorArea = lazy(() =>
  import('./components/EditorArea').then((module) => ({ default: module.EditorArea }))
)

const LAYOUT_KEY = 'vbacode.layout.v1'

interface LayoutState {
  sidebar: number
  ai: number
  console: number
}

const DEFAULT_LAYOUT: LayoutState = { sidebar: 252, ai: 360, console: 128 }

function readLayout(): LayoutState {
  try {
    const stored = JSON.parse(localStorage.getItem(LAYOUT_KEY) ?? '{}') as Partial<LayoutState>
    return {
      sidebar: Math.min(440, Math.max(180, stored.sidebar ?? DEFAULT_LAYOUT.sidebar)),
      ai: Math.min(560, Math.max(280, stored.ai ?? DEFAULT_LAYOUT.ai)),
      console: Math.min(420, Math.max(80, stored.console ?? DEFAULT_LAYOUT.console))
    }
  } catch {
    return DEFAULT_LAYOUT
  }
}

function ManageProjectDialog({ onClose }: { onClose: () => void }): React.JSX.Element {
  const project = useProject()
  const { t, locale } = useI18n()
  const [recent, setRecent] = useState<RecentProject[]>([])
  const [backups, setBackups] = useState<BackupInfo[]>([])
  const [backupsError, setBackupsError] = useState<string | null>(null)
  const [excelError, setExcelError] = useState<string | null>(null)

  useEffect(() => {
    void window.api.project.recent().then(setRecent)
  }, [])

  useEffect(() => {
    if (!project.project) return
    void window.api.project
      .backups()
      .then((items) => {
        setBackups(items)
        setBackupsError(null)
      })
      .catch((reason: unknown) =>
        setBackupsError(reason instanceof Error ? reason.message : t('project.listVersionsFailed'))
      )
  }, [project.project, t])

  const formatBackupDate = (value: number): string =>
    new Intl.DateTimeFormat(locale === 'pt' ? 'pt-PT' : 'en-US', {
      dateStyle: 'short',
      timeStyle: 'short'
    }).format(new Date(value))

  return (
    <div className="overlay" onClick={onClose}>
      <div className="dialog" onClick={(event) => event.stopPropagation()}>
        <div className="dialog-header">
          <h3>{t('project.title')}</h3>
          <button className="icon-btn" onClick={onClose}>
            <X size={15} />
          </button>
        </div>
        <div className="dialog-body">
          {project.project ? (
            <fieldset>
              <legend>{t('project.current')}</legend>
              <div className="field">
                <label>{project.fileName}</label>
                <span className="help mono">{project.path}</span>
              </div>
              <div className="note">
                {t('project.modulesMeta', {
                  count: project.project.modules.length,
                  codePage: project.project.codePage,
                  ms: project.readMs ?? '—'
                })}
              </div>
              {project.warnings.length > 0 ? (
                <div className="note" style={{ color: 'var(--warning)' }}>
                  {project.warnings.map((warning) => (
                    <div key={warning}>• {warning}</div>
                  ))}
                </div>
              ) : null}
              <div style={{ display: 'flex', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
                <button className="btn primary" onClick={() => void project.save()}>
                  <Save size={13} /> {t('common.save')}
                </button>
                <button className="btn" onClick={() => void project.save(true)}>
                  {t('project.saveAs')}
                </button>
                <button className="btn" onClick={() => void project.exportAll()}>
                  <Download size={13} /> {t('project.exportModules')}
                </button>
                <button className="btn" onClick={() => void project.exportAddin()}>
                  {t('project.exportAddin')}
                </button>
                <button
                  className="btn"
                  title={t('project.openInExcelTitle')}
                  onClick={() => {
                    setExcelError(null)
                    void window.api.project
                      .openInExcel()
                      .catch((reason: unknown) =>
                        setExcelError(
                          reason instanceof Error ? reason.message : t('project.openExcelFailed')
                        )
                      )
                  }}
                >
                  <ExternalLink size={13} /> {t('project.openInExcel')}
                </button>
                <button
                  className="btn danger"
                  onClick={() => {
                    void project.closeProject()
                    onClose()
                  }}
                >
                  <DoorClosed size={13} /> {t('project.close')}
                </button>
              </div>
              {excelError ? (
                <div className="note" style={{ color: 'var(--danger)' }}>
                  {excelError}
                </div>
              ) : null}
            </fieldset>
          ) : (
            <div className="note">{t('project.none')}</div>
          )}

          {project.project ? (
            <fieldset>
              <legend>
                <History size={13} /> {t('project.backups')}
              </legend>
              {backupsError ? (
                <div className="note" style={{ color: 'var(--danger)' }}>
                  {backupsError}
                </div>
              ) : backups.length === 0 ? (
                <div className="note">{t('project.backupsEmpty')}</div>
              ) : (
                <div className="backup-list">
                  {backups.map((backup) => (
                    <div className="backup-row" key={backup.path}>
                      <div>
                        <div className="name">{formatBackupDate(backup.createdAt)}</div>
                        <div className="mono">
                          {(backup.size / 1024).toFixed(0)} KB · {backup.fileName}
                        </div>
                      </div>
                      <button
                        className="btn"
                        disabled={project.busy}
                        title={t('project.restoreTitle')}
                        onClick={() => {
                          if (window.confirm(t('project.restoreConfirm')))
                            void project.restoreBackup(backup.path)
                        }}
                      >
                        <RotateCcw size={13} /> {t('project.restore')}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </fieldset>
          ) : null}

          <fieldset>
            <legend>{t('project.open')}</legend>
            <button className="btn primary" onClick={() => void project.open()}>
              <FolderOpen size={13} /> {t('project.openWithVba')}
            </button>
            {recent.length > 0 ? (
              <div style={{ marginTop: 10 }}>
                <div className="tree-section-label">{t('project.recent')}</div>
                {recent.map((item) => (
                  <button
                    key={item.path}
                    className="tree-item"
                    onClick={() => void project.openPath(item.path)}
                  >
                    <span className="name">{item.fileName}</span>
                    <span className="mono" style={{ color: 'var(--text-muted)', fontSize: 10 }}>
                      {item.path}
                    </span>
                  </button>
                ))}
              </div>
            ) : null}
          </fieldset>
          <div className="note">{t('project.note')}</div>
        </div>
      </div>
    </div>
  )
}

function Shell(): React.JSX.Element {
  const settings = useSettings()
  const project = useProject()
  const { t } = useI18n()
  const [view, setView] = useState<ShellView>('files')
  const [aiOpen, setAiOpen] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [manageOpen, setManageOpen] = useState(false)
  const [healthOpen, setHealthOpen] = useState(false)
  const [layout, setLayout] = useState<LayoutState>(readLayout)
  const [quickOpen, setQuickOpen] = useState(false)
  const [commandOpen, setCommandOpen] = useState(false)
  const [runOpen, setRunOpen] = useState(false)
  const [problemsCollapsed, setProblemsCollapsed] = useState(false)
  const [cursor, setCursor] = useState({ line: 1, column: 1 })
  const [webContextFiles, setWebContextFiles] = useState<WebContextFile[] | null>(null)
  const [extensions, setExtensions] = useState<InstalledExtension[]>([])
  const [shellToast, setShellToast] = useState<{ text: string; kind: 'info' | 'error' } | null>(
    null
  )

  const activeModule =
    project.project?.modules.find((module) => module.id === project.activeId) ?? null
  const activeDiagnostics = project.activeId
    ? (project.diagnostics.get(project.activeId) ?? [])
    : []
  const problemCount = Array.from(project.diagnostics.values()).reduce(
    (count, list) =>
      count +
      list.filter((item) => item.severity === 'error' || item.severity === 'warning').length,
    0
  )
  const blockingErrors = Array.from(project.diagnostics.values()).reduce(
    (count, list) => count + list.filter((item) => item.severity === 'error').length,
    0
  )

  useEffect(() => {
    localStorage.setItem(LAYOUT_KEY, JSON.stringify(layout))
  }, [layout])

  const notify = (text: string, kind: 'info' | 'error' = 'info'): void => {
    setShellToast({ text, kind })
    window.setTimeout(() => setShellToast(null), 5000)
  }

  useEffect(() => {
    const load = (): void => {
      void window.api.extensions
        .list()
        .then(setExtensions)
        .catch(() => setExtensions([]))
    }
    load()
    const onChange = (): void => load()
    window.addEventListener('vbacode:extensions-changed', onChange)
    return () => window.removeEventListener('vbacode:extensions-changed', onChange)
  }, [])

  useEffect(() => {
    if (!settings.snapshot) return
    const features = settings.snapshot.settings.features
    if (!features.webSurface && view === 'web') {
      queueMicrotask(() => setView('files'))
    }
    if (!features.github && view === 'github') {
      queueMicrotask(() => setView('files'))
    }
  }, [settings.snapshot, view])

  const resolvedTheme: 'dark' | 'light' =
    settings.snapshot?.settings.theme === 'light' ||
    (settings.snapshot?.settings.theme === 'system' &&
      document.documentElement.dataset.theme === 'light')
      ? 'light'
      : 'dark'

  const insertSnippet = (code: string): void => {
    if (!activeModule) {
      project.createModuleFromTemplate('Snippet', code, 'module')
      return
    }
    const content = activeModule.content.replace(/\r\n/g, '\n')
    const lines = content.split('\n')
    const lineIndex = Math.min(Math.max(cursor.line - 1, 0), lines.length - 1)
    const columnIndex = Math.min(Math.max(cursor.column - 1, 0), lines[lineIndex].length)
    const offset =
      lines.slice(0, lineIndex).reduce((total, line) => total + line.length + 1, 0) + columnIndex
    const inserted = code.endsWith('\n') ? code : `${code}\n`
    const next = content.slice(0, offset) + inserted + content.slice(offset)
    project.updateContent(activeModule.id, next)
    const insertedLines = inserted.split('\n')
    project.revealDiagnostic(
      activeModule.id,
      lineIndex + insertedLines.length - 1,
      insertedLines[insertedLines.length - 1].length + 1
    )
  }

  const useTemplate = (entry: LibraryEntry): void => {
    const code = applyTemplatePlaceholders(entry.code, {
      nome: entry.suggestedName ?? entry.title
    })
    project.createModuleFromTemplate(
      entry.suggestedName ?? entry.title,
      code,
      entry.moduleKind === 'class' ? 'class' : 'module'
    )
  }

  const runSurfaceMacro = async (macro: string): Promise<{ ok: boolean; message: string }> => {
    if (!project.project) {
      return { ok: false, message: 'Abra um projecto antes de executar macros.' }
    }
    if (project.pendingChanges > 0) {
      const saved = await project.save()
      if (!saved) return { ok: false, message: 'A gravação foi cancelada; macro não executada.' }
    }
    try {
      const result = await window.api.vbe.run({ mode: 'run', macro })
      project.appendRuntimeLog(`[Web Surface] ${macro}: ${result.message}`)
      return { ok: result.ok, message: result.message }
    } catch (reason) {
      return {
        ok: false,
        message: reason instanceof Error ? reason.message : 'Falha ao executar a macro.'
      }
    }
  }

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'F5' && project.project) {
        event.preventDefault()
        setRunOpen(true)
        return
      }
      const ctrl = event.ctrlKey || event.metaKey
      if (!ctrl) return
      const key = event.key.toLowerCase()
      if (key === 'w') {
        event.preventDefault()
        if (project.activeId) project.closeTab(project.activeId)
        return
      }
      if (event.key === 'Tab') {
        event.preventDefault()
        if (!project.activeId || project.openIds.length < 2) return
        const position = project.openIds.indexOf(project.activeId)
        const delta = event.shiftKey ? -1 : 1
        const next = (position + delta + project.openIds.length) % project.openIds.length
        project.setActive(project.openIds[next])
        return
      }
      if (key === 'j') {
        event.preventDefault()
        setProblemsCollapsed((current) => !current)
        return
      }
      if (event.key === ',') {
        event.preventDefault()
        setSettingsOpen(true)
        return
      }
      if (key === 'p' && event.shiftKey) {
        event.preventDefault()
        setCommandOpen(true)
        return
      }
      if (key === 'f' && event.shiftKey && event.altKey) {
        event.preventDefault()
        project.formatActive()
        return
      }
      if (key === 'f' && event.shiftKey) {
        event.preventDefault()
        if (project.project) setQuickOpen(true)
        return
      }
      if (key === 'o') {
        event.preventDefault()
        void project.open()
      }
      if (key === 's') {
        event.preventDefault()
        void project.save(event.shiftKey)
      }
      if (key === 'p') {
        event.preventDefault()
        if (project.project) setQuickOpen(true)
      }
      if (key === 'h' && event.shiftKey) {
        event.preventDefault()
        if (project.project) setHealthOpen(true)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [project])

  useEffect(() => {
    const onCommand = (event: Event): void => {
      if ((event as CustomEvent<string>).detail === 'format') project.formatActive()
    }
    window.addEventListener('vbacode:editor-command', onCommand)
    return () => window.removeEventListener('vbacode:editor-command', onCommand)
  }, [project])

  useEffect(() => {
    if (!settings.snapshot) return
    document.title = `${project.fileName ?? 'vbacode'} — VBACODE`
  }, [settings.snapshot, project.fileName])

  if (!settings.snapshot) {
    return (
      <div className="empty-state" style={{ background: 'var(--bg)' }}>
        <h2>{t('loading.settings')}</h2>
        {settings.error ? <p>{settings.error}</p> : null}
      </div>
    )
  }
  const snapshot = settings.snapshot

  const commands: CommandAction[] = [
    {
      id: 'open',
      label: t('cmd.open'),
      detail: t('cmd.openDetail'),
      shortcut: 'Ctrl+O',
      run: () => void project.open()
    },
    {
      id: 'save',
      label: t('cmd.save'),
      shortcut: 'Ctrl+S',
      run: () => void project.save()
    },
    {
      id: 'save-as',
      label: t('cmd.saveAs'),
      shortcut: 'Ctrl+Shift+S',
      run: () => void project.save(true)
    },
    {
      id: 'run',
      label: t('cmd.run'),
      detail: t('cmd.runDetail'),
      shortcut: 'F5',
      run: () => setRunOpen(true)
    },
    {
      id: 'format',
      label: t('cmd.format'),
      shortcut: 'Shift+Alt+F',
      run: () => project.formatActive()
    },
    {
      id: 'search',
      label: t('cmd.search'),
      detail: t('cmd.searchDetail'),
      shortcut: 'Ctrl+Shift+F',
      run: () => setQuickOpen(true)
    },
    {
      id: 'health',
      label: t('cmd.health'),
      detail: t('cmd.healthDetail'),
      shortcut: 'Ctrl+Shift+H',
      run: () => setHealthOpen(true)
    },
    {
      id: 'export-modules',
      label: t('cmd.exportModules'),
      run: () => void project.exportAll()
    },
    {
      id: 'export-addin',
      label: t('cmd.exportAddin'),
      run: () => void project.exportAddin()
    },
    {
      id: 'web-surface',
      label: t('cmd.web'),
      detail: t('cmd.webDetail'),
      run: () => {
        if (snapshot.settings.features.webSurface) setView('web')
        else setView('extensions')
      }
    },
    {
      id: 'ribbon',
      label: t('cmd.ribbon'),
      run: () => setView('ribbon')
    },
    {
      id: 'extensions',
      label: t('extensions.title'),
      run: () => setView('extensions')
    },
    {
      id: 'github',
      label: t('github.title'),
      run: () => setView('github')
    },
    {
      id: 'console',
      label: problemsCollapsed ? t('cmd.consoleShow') : t('cmd.consoleHide'),
      shortcut: 'Ctrl+J',
      run: () => setProblemsCollapsed((current) => !current)
    },
    {
      id: 'ai',
      label: aiOpen ? t('cmd.aiHide') : t('cmd.aiShow'),
      run: () => setAiOpen((current) => !current)
    },
    {
      id: 'settings',
      label: t('cmd.settings'),
      shortcut: 'Ctrl+,',
      run: () => setSettingsOpen(true)
    },
    {
      id: 'manage',
      label: t('cmd.manage'),
      run: () => setManageOpen(true)
    },
    ...extensions
      .filter((extension) => extension.enabled)
      .flatMap((extension): CommandAction[] => {
        const commands = extension.manifest.contributes?.commands ?? []
        const snippets = extension.manifest.contributes?.snippets ?? []
        const templates = extension.manifest.contributes?.templates ?? []
        return [
          ...commands.map((command) => ({
            id: `ext:${extension.manifest.id}:${command.id}`,
            label: `${command.title} · ${extension.manifest.name}`,
            detail: command.description,
            run: () => {
              if (command.action.type === 'insertText') insertSnippet(command.action.text)
              else if (command.action.type === 'createModule') {
                project.createModuleFromTemplate(
                  command.action.name,
                  command.action.code,
                  command.action.kind
                )
              } else {
                void runSurfaceMacro(command.action.macro)
              }
            }
          })),
          ...snippets.map((snippet) => ({
            id: `ext:${extension.manifest.id}:snippet:${snippet.id}`,
            label: `${snippet.name} · ${extension.manifest.name}`,
            detail: snippet.description ?? 'Snippet',
            run: () => insertSnippet(snippet.code)
          })),
          ...templates.map((template) => ({
            id: `ext:${extension.manifest.id}:template:${template.id}`,
            label: `${template.title} · ${extension.manifest.name}`,
            detail: 'Template',
            run: () =>
              project.createModuleFromTemplate(
                template.suggestedName ?? template.title,
                template.code,
                template.kind
              )
          }))
        ]
      })
  ]

  return (
    <div className="app">
      <Titlebar
        fileName={project.fileName}
        dirtyCount={project.pendingChanges}
        aiOpen={aiOpen}
        theme={resolvedTheme}
        onOpen={() => void project.open()}
        onSave={() => void project.save()}
        onSaveAs={() => void project.save(true)}
        onExportAll={() => void project.exportAll()}
        onExportAddin={() => void project.exportAddin()}
        onCloseProject={() => void project.closeProject()}
        onToggleAi={() => setAiOpen((current) => !current)}
        onOpenSettings={() => setSettingsOpen(true)}
        onToggleTheme={() => {
          const current = snapshot.settings.theme
          const resolved =
            current === 'system'
              ? document.documentElement.dataset.theme === 'light'
                ? 'light'
                : 'dark'
              : current
          void settings.update({ theme: resolved === 'light' ? 'dark' : 'light' })
        }}
        onManageProject={() => setManageOpen(true)}
        onProjectHealth={() => setHealthOpen(true)}
        onShowView={setView}
        onToggleConsole={() => setProblemsCollapsed((current) => !current)}
        onQuickOpen={() => {
          if (project.project) setQuickOpen(true)
        }}
        onCommandPalette={() => setCommandOpen(true)}
        onRunMacro={() => {
          if (project.project) setRunOpen(true)
        }}
        features={snapshot.settings.features}
      />

      <div className="workspace">
        <ActivityBar
          view={view}
          hasProject={Boolean(project.project)}
          problemCount={problemCount}
          features={snapshot.settings.features}
          onSelect={setView}
          onSearch={() => {
            if (project.project) setQuickOpen(true)
          }}
          onManageProject={() => setManageOpen(true)}
          onOpenSettings={() => setSettingsOpen(true)}
        />

        {(view === 'files' || view === 'library') && project.project ? (
          <>
            <div className="sidebar-wrap" style={{ width: layout.sidebar }}>
              {view === 'files' ? (
                <ProjectTree
                  project={project.project}
                  fileName={project.fileName}
                  activeId={project.activeId}
                  dirty={project.dirty}
                  onOpen={() => void project.open()}
                  onSelect={project.setActive}
                  onCreate={project.createNewModule}
                  onImport={() => void project.importModules()}
                  onExportAll={() => void project.exportAll()}
                  onExport={(id) => {
                    const module = project.project?.modules.find((item) => item.id === id)
                    if (!module) return
                    void window.api.modules
                      .export({ fileName: moduleFileName(module), text: exportModuleText(module) })
                      .catch(() => undefined)
                  }}
                  onRename={project.rename}
                  onRemove={project.remove}
                />
              ) : (
                <LibraryPanel
                  hasProject={Boolean(project.project)}
                  onInsertSnippet={insertSnippet}
                  onUseTemplate={useTemplate}
                />
              )}
            </div>
            <Splitter
              axis="x"
              label="Explorer width"
              value={layout.sidebar}
              min={180}
              max={440}
              reset={DEFAULT_LAYOUT.sidebar}
              onChange={(sidebar) => setLayout((current) => ({ ...current, sidebar }))}
            />
          </>
        ) : null}

        <div className="main">
          {view === 'extensions' ? (
            <ExtensionsPanel
              features={snapshot.settings.features}
              onFeatureChange={async (patch) => {
                const features = { ...snapshot.settings.features, ...patch }
                await settings.update({ features })
              }}
              onOpenWeb={() => setView('web')}
              onOpenGithub={() => setView('github')}
              onNotify={notify}
            />
          ) : view === 'github' ? (
            <GitHubPanel projectPath={project.path} onNotify={notify} />
          ) : view === 'web' ? (
            <WebSurface
              modules={project.project?.modules ?? []}
              onRunMacro={runSurfaceMacro}
              onLog={project.appendRuntimeLog}
              onContextChange={setWebContextFiles}
            />
          ) : view === 'ribbon' ? (
            <RibbonDesigner
              definition={project.ribbonDefinition}
              dirty={project.ribbonDirty}
              busy={project.busy}
              onUpdate={project.updateRibbon}
              onCreate={project.createRibbon}
              onGenerateCallbacks={project.generateRibbonCallbacks}
            />
          ) : !project.project ? (
            <Welcome
              onOpen={() => void project.open()}
              onOpenPath={(path) => void project.openPath(path)}
              onShowWeb={() =>
                setView(snapshot.settings.features.webSurface ? 'web' : 'extensions')
              }
              onOpenSettings={() => setSettingsOpen(true)}
            />
          ) : (
            <>
              <Suspense
                fallback={
                  <div className="empty-state editor-loading">
                    <h2>{t('loading.editor')}</h2>
                    <p>{t('loading.editorDetail')}</p>
                  </div>
                }
              >
                <EditorArea
                  project={project.project}
                  activeId={project.activeId}
                  openIds={project.openIds}
                  dirty={project.dirty}
                  diagnostics={project.diagnostics}
                  reveal={project.reveal}
                  settings={snapshot.settings}
                  aiReady={snapshot.providers.some((provider) => provider.hasKey)}
                  onSelect={project.setActive}
                  onCloseTab={project.closeTab}
                  onChange={project.updateContent}
                  onCursor={(line, column) => setCursor({ line, column })}
                  onOpenProject={() => void project.open()}
                  onCreate={project.createNewModule}
                  onQuickOpen={() => setQuickOpen(true)}
                />
              </Suspense>
              {!problemsCollapsed ? (
                <Splitter
                  axis="y"
                  label="Console height"
                  value={layout.console}
                  min={80}
                  max={420}
                  invert
                  reset={DEFAULT_LAYOUT.console}
                  onChange={(consoleHeight) =>
                    setLayout((current) => ({ ...current, console: consoleHeight }))
                  }
                />
              ) : null}
              <ProblemsPanel
                project={project.project}
                diagnostics={project.diagnostics}
                status={project.status}
                runtimeLog={project.runtimeLog}
                collapsed={problemsCollapsed}
                height={layout.console}
                onToggle={() => setProblemsCollapsed((current) => !current)}
                onReveal={project.revealDiagnostic}
              />
            </>
          )}
        </div>

        {aiOpen ? (
          <>
            <Splitter
              axis="x"
              label="AI Assistant width"
              value={layout.ai}
              min={280}
              max={560}
              invert
              reset={DEFAULT_LAYOUT.ai}
              onChange={(aiWidth) => setLayout((current) => ({ ...current, ai: aiWidth }))}
            />
            <div className="ai-wrap" style={{ width: layout.ai }}>
              <AiPanel
                snapshot={snapshot}
                module={activeModule}
                diagnostics={activeDiagnostics}
                webFiles={webContextFiles}
                onOpenSettings={() => setSettingsOpen(true)}
              />
            </div>
          </>
        ) : null}
      </div>

      <StatusBar
        project={project.project}
        activeName={activeModule?.name}
        activeKind={activeModule?.kind}
        path={project.path}
        cursor={cursor}
        dirtyCount={project.pendingChanges}
        diagnostics={project.diagnostics}
        analysisMs={project.analysisMs}
        saveMs={project.saveMs}
        readMs={project.readMs}
        status={project.status}
      />

      {project.notification ? (
        <button
          className={`toast ${project.notification.kind === 'error' ? 'error' : ''}`}
          onClick={project.dismissNotification}
        >
          {project.notification.text}
        </button>
      ) : null}
      {shellToast ? (
        <button
          className={`toast shell-toast ${shellToast.kind === 'error' ? 'error' : ''}`}
          onClick={() => setShellToast(null)}
        >
          {shellToast.text}
        </button>
      ) : null}

      {settingsOpen ? (
        <SettingsDialog
          snapshot={snapshot}
          onClose={() => setSettingsOpen(false)}
          onUpdate={settings.update}
          onSetKey={settings.setApiKey}
          onClearKey={settings.clearApiKey}
          onClearCache={async () => {
            await window.api.ai.clearCache()
          }}
        />
      ) : null}
      {manageOpen ? <ManageProjectDialog onClose={() => setManageOpen(false)} /> : null}
      {healthOpen && project.project ? (
        <ProjectHealthDialog onClose={() => setHealthOpen(false)} />
      ) : null}
      {quickOpen && project.project ? (
        <QuickOpen
          project={project.project}
          onSelect={project.setActive}
          onReveal={project.revealDiagnostic}
          onClose={() => setQuickOpen(false)}
        />
      ) : null}
      {commandOpen ? (
        <CommandPalette actions={commands} onClose={() => setCommandOpen(false)} />
      ) : null}
      {runOpen && project.project ? (
        <RunDialog
          project={project.project}
          blockingErrors={blockingErrors}
          onSave={() => project.save()}
          onLog={project.appendRuntimeLog}
          onClose={() => setRunOpen(false)}
        />
      ) : null}
    </div>
  )
}

export default function App(): React.JSX.Element {
  const settings = useSettingsState()
  const project = useProjectState()
  return (
    <SettingsProvider value={settings}>
      <I18nProvider locale={settings.snapshot?.settings.language ?? 'en'}>
        <ProjectProvider value={project}>
          <Shell />
        </ProjectProvider>
      </I18nProvider>
    </SettingsProvider>
  )
}
