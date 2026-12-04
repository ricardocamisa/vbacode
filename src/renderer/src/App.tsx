import { useEffect, useState } from 'react'
import { FolderOpen, Save, Download, X, DoorClosed, RotateCcw, History } from 'lucide-react'
import { ActivityBar, Titlebar, type ShellView } from './components/Chrome'
import { ProjectTree } from './components/ProjectTree'
import { EditorArea } from './components/EditorArea'
import { ProblemsPanel } from './components/ProblemsPanel'
import { AiPanel } from './components/AiPanel'
import { SettingsDialog } from './components/SettingsDialog'
import { QuickOpen } from './components/QuickOpen'
import { RunDialog } from './components/RunDialog'
import { RibbonDesigner } from './components/RibbonDesigner'
import { LibraryPanel } from './components/LibraryPanel'
import { ProjectProvider, useProject, useProjectState } from './hooks/useProject'
import { SettingsProvider, useSettings, useSettingsState } from './hooks/useSettings'
import type { BackupInfo, RecentProject } from '../../shared/api'
import { exportModuleText, moduleFileName } from '../../core/vba/project'
import { applyTemplatePlaceholders, type LibraryEntry } from '../../core/vba/library'

function ManageProjectDialog({ onClose }: { onClose: () => void }): React.JSX.Element {
  const project = useProject()
  const [recent, setRecent] = useState<RecentProject[]>([])
  const [backups, setBackups] = useState<BackupInfo[]>([])
  const [backupsError, setBackupsError] = useState<string | null>(null)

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
        setBackupsError(reason instanceof Error ? reason.message : 'Falha ao listar versões.')
      )
  }, [project.project])

  const formatBackupDate = (value: number): string =>
    new Intl.DateTimeFormat('pt-PT', {
      dateStyle: 'short',
      timeStyle: 'short'
    }).format(new Date(value))

  return (
    <div className="overlay" onClick={onClose}>
      <div className="dialog" onClick={(event) => event.stopPropagation()}>
        <div className="dialog-header">
          <h3>Projecto</h3>
          <button className="icon-btn" onClick={onClose}>
            <X size={15} />
          </button>
        </div>
        <div className="dialog-body">
          {project.project ? (
            <fieldset>
              <legend>Projecto actual</legend>
              <div className="field">
                <label>{project.fileName}</label>
                <span className="help mono">{project.path}</span>
              </div>
              <div className="note">
                {project.project.modules.length} módulos · code page {project.project.codePage} ·
                leitura {project.readMs ?? '—'} ms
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
                  <Save size={13} /> Guardar
                </button>
                <button className="btn" onClick={() => void project.save(true)}>
                  Guardar como…
                </button>
                <button className="btn" onClick={() => void project.exportAll()}>
                  <Download size={13} /> Exportar módulos
                </button>
                <button className="btn" onClick={() => void project.exportAddin()}>
                  Exportar .xlam
                </button>
                <button
                  className="btn danger"
                  onClick={() => {
                    void project.closeProject()
                    onClose()
                  }}
                >
                  <DoorClosed size={13} /> Fechar projecto
                </button>
              </div>
            </fieldset>
          ) : (
            <div className="note">Nenhum projecto aberto. Abra um ficheiro Office com VBA.</div>
          )}

          {project.project ? (
            <fieldset>
              <legend>
                <History size={13} /> Versões anteriores
              </legend>
              {backupsError ? (
                <div className="note" style={{ color: 'var(--danger)' }}>
                  {backupsError}
                </div>
              ) : backups.length === 0 ? (
                <div className="note">
                  Ainda não existem cópias. É criada uma antes de cada gravação.
                </div>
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
                        title="Substituir o projecto actual por esta versão"
                        onClick={() => {
                          if (
                            window.confirm(
                              'Restaurar esta versão? O estado actual será copiado para backups antes da substituição.'
                            )
                          )
                            void project.restoreBackup(backup.path)
                        }}
                      >
                        <RotateCcw size={13} /> Restaurar
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </fieldset>
          ) : null}

          <fieldset>
            <legend>Abrir</legend>
            <button className="btn primary" onClick={() => void project.open()}>
              <FolderOpen size={13} /> Abrir projecto com VBA
            </button>
            {recent.length > 0 ? (
              <div style={{ marginTop: 10 }}>
                <div className="tree-section-label">Recentes</div>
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
          <div className="note">
            A eliminação de módulos remove o stream, o designer associado (quando existe), a entrada
            no índice binário e a declaração no PROJECT. A escrita é validada por releitura antes de
            substituir o ficheiro; a versão anterior fica disponível acima. A importação de
            formulários traz apenas o código: o designer binário não é reconstruído.
          </div>
        </div>
      </div>
    </div>
  )
}

function Shell(): React.JSX.Element {
  const settings = useSettings()
  const project = useProject()
  const [view, setView] = useState<ShellView>('files')
  const [aiOpen, setAiOpen] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [manageOpen, setManageOpen] = useState(false)
  const [quickOpen, setQuickOpen] = useState(false)
  const [runOpen, setRunOpen] = useState(false)
  const [problemsCollapsed, setProblemsCollapsed] = useState(false)
  const [cursor, setCursor] = useState({ line: 1, column: 1 })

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

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'F5' && project.project) {
        event.preventDefault()
        setRunOpen(true)
        return
      }
      const ctrl = event.ctrlKey || event.metaKey
      if (!ctrl) return
      if (event.key.toLowerCase() === 'o') {
        event.preventDefault()
        void project.open()
      }
      if (event.key.toLowerCase() === 's') {
        event.preventDefault()
        void project.save(event.shiftKey)
      }
      if (event.key.toLowerCase() === 'p') {
        event.preventDefault()
        if (project.project) setQuickOpen(true)
      }
      if (event.key.toLowerCase() === 'f' && event.shiftKey) {
        event.preventDefault()
        project.formatActive()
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
        <h2>A carregar preferências…</h2>
        {settings.error ? <p>{settings.error}</p> : null}
      </div>
    )
  }

  return (
    <div className="app">
      <Titlebar
        fileName={project.fileName}
        dirtyCount={project.pendingChanges}
        aiOpen={aiOpen}
        onOpen={() => void project.open()}
        onSave={() => void project.save()}
        onSaveAs={() => void project.save(true)}
        onExportAll={() => void project.exportAll()}
        onExportAddin={() => void project.exportAddin()}
        onCloseProject={() => void project.closeProject()}
        onToggleAi={() => setAiOpen((current) => !current)}
        onOpenSettings={() => setSettingsOpen(true)}
        onToggleTheme={() => {
          const current = settings.snapshot?.settings.theme
          const resolved =
            current === 'system'
              ? document.documentElement.dataset.theme === 'light'
                ? 'light'
                : 'dark'
              : current
          void settings.update({ theme: resolved === 'light' ? 'dark' : 'light' })
        }}
        onManageProject={() => setManageOpen(true)}
        onShowView={setView}
        onToggleConsole={() => setProblemsCollapsed((current) => !current)}
        onQuickOpen={() => {
          if (project.project) setQuickOpen(true)
        }}
        onRunMacro={() => {
          if (project.project) setRunOpen(true)
        }}
      />

      <div className="workspace">
        <ActivityBar
          view={view}
          problemCount={problemCount}
          onSelect={setView}
          onSearch={() => {
            if (project.project) setQuickOpen(true)
          }}
          onManageProject={() => setManageOpen(true)}
          onOpenSettings={() => setSettingsOpen(true)}
        />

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
        ) : null}

        {view === 'library' ? (
          <LibraryPanel
            hasProject={Boolean(project.project)}
            onInsertSnippet={insertSnippet}
            onUseTemplate={useTemplate}
          />
        ) : null}

        <div className="main">
          {view === 'ribbon' ? (
            <RibbonDesigner
              definition={project.ribbonDefinition}
              dirty={project.ribbonDirty}
              busy={project.busy}
              onUpdate={project.updateRibbon}
              onCreate={project.createRibbon}
              onGenerateCallbacks={project.generateRibbonCallbacks}
            />
          ) : (
            <>
              <EditorArea
                project={project.project}
                activeId={project.activeId}
                openIds={project.openIds}
                dirty={project.dirty}
                diagnostics={project.diagnostics}
                reveal={project.reveal}
                settings={settings.snapshot.settings}
                onSelect={project.setActive}
                onCloseTab={project.closeTab}
                onChange={project.updateContent}
                onCursor={(line, column) => setCursor({ line, column })}
                onOpenProject={() => void project.open()}
                onCreate={project.createNewModule}
                onQuickOpen={() => {
                  if (project.project) setQuickOpen(true)
                }}
              />
              <ProblemsPanel
                project={project.project}
                diagnostics={project.diagnostics}
                status={project.status}
                runtimeLog={project.runtimeLog}
                collapsed={problemsCollapsed}
                onToggle={() => setProblemsCollapsed((current) => !current)}
                onReveal={project.revealDiagnostic}
              />
            </>
          )}
        </div>

        {aiOpen ? (
          <AiPanel
            snapshot={settings.snapshot}
            module={activeModule}
            diagnostics={activeDiagnostics}
            onOpenSettings={() => setSettingsOpen(true)}
          />
        ) : null}
      </div>

      {project.notification ? (
        <button
          className={`toast ${project.notification.kind === 'error' ? 'error' : ''}`}
          onClick={project.dismissNotification}
        >
          {project.notification.text}
        </button>
      ) : null}

      {settingsOpen ? (
        <SettingsDialog
          snapshot={settings.snapshot}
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
      {quickOpen && project.project ? (
        <QuickOpen
          project={project.project}
          onSelect={project.setActive}
          onClose={() => setQuickOpen(false)}
        />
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
      <ProjectProvider value={project}>
        <Shell />
      </ProjectProvider>
    </SettingsProvider>
  )
}
