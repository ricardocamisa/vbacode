import { useEffect, useState } from 'react'
import {
  Blocks,
  Files,
  GitBranch,
  GitPullRequest as Github,
  Globe2,
  LayoutGrid,
  LayoutTemplate,
  Minus,
  Moon,
  Search,
  Settings,
  Sparkles,
  Square,
  Sun,
  X
} from 'lucide-react'
import type { FeatureSettings } from '../../../shared/api'
import { useI18n } from '../i18n'

export type ShellView = 'files' | 'library' | 'ribbon' | 'web' | 'extensions' | 'github'

interface MenuAction {
  label: string
  shortcut?: string
  disabled?: boolean
  run?: () => void
}

interface TitlebarProps {
  fileName: string | null
  dirtyCount: number
  aiOpen: boolean
  theme: 'dark' | 'light'
  onOpen: () => void
  onSave: () => void
  onSaveAs: () => void
  onExportAll: () => void
  onExportAddin: () => void
  onCloseProject: () => void
  onToggleAi: () => void
  onOpenSettings: () => void
  onToggleTheme: () => void
  onManageProject: () => void
  onProjectHealth: () => void
  onShowView: (view: ShellView) => void
  onToggleConsole: () => void
  onQuickOpen: () => void
  onCommandPalette: () => void
  onRunMacro: () => void
  features: FeatureSettings
}

type MenuName = 'file' | 'edit' | 'selection' | 'view'

function sendEditorCommand(command: string): void {
  window.dispatchEvent(new CustomEvent('vbacode:editor-command', { detail: command }))
}

function MenuButton({
  label,
  name,
  open,
  items,
  onOpen,
  onClose
}: {
  label: string
  name: MenuName
  open: MenuName | null
  items: MenuAction[]
  onOpen: (name: MenuName) => void
  onClose: () => void
}): React.JSX.Element {
  const active = open === name
  return (
    <div className="menu-root">
      <button
        className={`menu-trigger ${active ? 'active' : ''}`}
        onClick={(event) => {
          event.stopPropagation()
          if (active) onClose()
          else onOpen(name)
        }}
        onMouseEnter={() => {
          if (open && open !== name) onOpen(name)
        }}
      >
        {label}
      </button>
      {active ? (
        <div className="menu-popover" onClick={(event) => event.stopPropagation()}>
          {items.map((item, index) =>
            item.label === '-' ? (
              <div className="menu-separator" key={`separator-${index}`} />
            ) : (
              <button
                key={item.label}
                className={`menu-entry ${item.disabled ? 'disabled' : ''}`}
                disabled={item.disabled}
                onClick={() => {
                  onClose()
                  item.run?.()
                }}
              >
                <span>{item.label}</span>
                {item.shortcut ? <kbd>{item.shortcut}</kbd> : null}
              </button>
            )
          )}
        </div>
      ) : null}
    </div>
  )
}

function RestoreIcon(): React.JSX.Element {
  return (
    <svg
      width={12}
      height={12}
      viewBox="0 0 12 12"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.4}
      strokeLinecap="square"
      aria-hidden="true"
    >
      <rect x="1.25" y="4.25" width="6.5" height="6.5" />
      <path d="M4.25 4.25V1.25h6.5v6.5h-3" />
    </svg>
  )
}

export function Titlebar(props: TitlebarProps): React.JSX.Element {
  const { t } = useI18n()
  const nativeControls = window.api.platform === 'win32'
  const [maximized, setMaximized] = useState(false)
  const [openMenu, setOpenMenu] = useState<MenuName | null>(null)

  useEffect(() => {
    if (nativeControls) return
    return window.api.window.subscribeWindowState(setMaximized)
  }, [nativeControls])

  useEffect(() => {
    if (!openMenu) return
    const close = (): void => setOpenMenu(null)
    window.addEventListener('click', close)
    return () => window.removeEventListener('click', close)
  }, [openMenu])

  const fileItems: MenuAction[] = [
    { label: 'Open Project…', shortcut: 'Ctrl+O', run: props.onOpen },
    { label: 'Save', shortcut: 'Ctrl+S', run: props.onSave, disabled: props.dirtyCount === 0 },
    { label: 'Save As…', shortcut: 'Ctrl+Shift+S', run: props.onSaveAs },
    { label: '-' },
    { label: 'Export Modules…', run: props.onExportAll, disabled: !props.fileName },
    { label: 'Export .xlam', run: props.onExportAddin, disabled: !props.fileName },
    { label: 'Project Manager…', run: props.onManageProject },
    { label: '-' },
    {
      label: 'Close Project',
      run: props.onCloseProject,
      disabled: !props.fileName
    },
    { label: 'Exit', shortcut: 'Alt+F4', run: () => void window.api.window.close() }
  ]

  const editItems: MenuAction[] = [
    { label: 'Undo', shortcut: 'Ctrl+Z', run: () => sendEditorCommand('undo') },
    { label: 'Redo', shortcut: 'Ctrl+Y', run: () => sendEditorCommand('redo') },
    { label: '-' },
    { label: 'Command Palette…', shortcut: 'Ctrl+Shift+P', run: props.onCommandPalette },
    { label: 'Find Module…', shortcut: 'Ctrl+P', run: props.onQuickOpen },
    { label: 'Find in Project…', shortcut: 'Ctrl+Shift+F', run: props.onQuickOpen },
    { label: 'Format Document', shortcut: 'Shift+Alt+F', run: () => sendEditorCommand('format') }
  ]

  const selectionItems: MenuAction[] = [
    { label: 'Select All', shortcut: 'Ctrl+A', run: () => sendEditorCommand('selectAll') },
    { label: 'Find Module…', shortcut: 'Ctrl+P', run: props.onQuickOpen },
    { label: '-' },
    { label: 'Go to Project Manager…', run: props.onManageProject }
  ]

  const viewItems: MenuAction[] = [
    { label: 'Explorer', run: () => props.onShowView('files') },
    { label: 'Library', run: () => props.onShowView('library') },
    { label: 'Ribbon Designer', run: () => props.onShowView('ribbon') },
    { label: 'Extensions', run: () => props.onShowView('extensions') },
    ...(props.features.webSurface
      ? [{ label: 'Web Surface', run: () => props.onShowView('web') }]
      : []),
    ...(props.features.github
      ? [{ label: 'Source Control', run: () => props.onShowView('github') }]
      : []),
    { label: '-' },
    { label: props.aiOpen ? 'Hide AI Assistant' : 'Show AI Assistant', run: props.onToggleAi },
    { label: 'Toggle Console', run: props.onToggleConsole },
    { label: '-' },
    {
      label: 'Project Health…',
      shortcut: 'Ctrl+Shift+H',
      run: props.onProjectHealth,
      disabled: !props.fileName
    },
    {
      label: 'Run / Compile…',
      shortcut: 'F5',
      run: props.onRunMacro,
      disabled: !props.fileName
    },
    { label: '-' },
    { label: 'Toggle Theme', run: props.onToggleTheme },
    { label: 'Preferences…', run: props.onOpenSettings }
  ]

  return (
    <header className={`titlebar ${nativeControls ? 'native-window-controls' : ''}`}>
      <div className="titlebar-menu">
        <MenuButton
          label="File"
          name="file"
          open={openMenu}
          items={fileItems}
          onOpen={setOpenMenu}
          onClose={() => setOpenMenu(null)}
        />
        <MenuButton
          label="Edit"
          name="edit"
          open={openMenu}
          items={editItems}
          onOpen={setOpenMenu}
          onClose={() => setOpenMenu(null)}
        />
        <MenuButton
          label="Selection"
          name="selection"
          open={openMenu}
          items={selectionItems}
          onOpen={setOpenMenu}
          onClose={() => setOpenMenu(null)}
        />
        <MenuButton
          label="View"
          name="view"
          open={openMenu}
          items={viewItems}
          onOpen={setOpenMenu}
          onClose={() => setOpenMenu(null)}
        />
      </div>

      <div className="wordmark" aria-label="VBACODE">
        VBACODE
      </div>

      <div className="titlebar-actions">
        {props.dirtyCount > 0 ? (
          <span className="dirty-indicator" title={t('status.dirty', { count: props.dirtyCount })}>
            {t('status.dirty', { count: props.dirtyCount })}
          </span>
        ) : null}
        <button
          className="icon-btn titlebar-icon"
          title={props.theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
          aria-label={props.theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
          onClick={props.onToggleTheme}
        >
          {props.theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
        </button>
        <button
          className={`panel-toggle ${props.aiOpen ? 'active' : ''}`}
          title={props.aiOpen ? 'Hide AI Assistant' : 'Show AI Assistant'}
          aria-label={props.aiOpen ? 'Hide AI Assistant' : 'Show AI Assistant'}
          aria-pressed={props.aiOpen}
          onClick={props.onToggleAi}
        >
          <Sparkles size={17} />
        </button>
        {nativeControls ? null : (
          <div className="window-controls">
            <button
              title="Minimize"
              aria-label="Minimize"
              onClick={() => void window.api.window.minimize()}
            >
              <Minus size={14} />
            </button>
            <button
              title={maximized ? 'Restore' : 'Maximize'}
              aria-label={maximized ? 'Restore' : 'Maximize'}
              onClick={() => void window.api.window.toggleMaximize()}
            >
              {maximized ? <RestoreIcon /> : <Square size={12} />}
            </button>
            <button
              className="close"
              title="Close"
              aria-label="Close"
              onClick={() => void window.api.window.close()}
            >
              <X size={15} />
            </button>
          </div>
        )}
      </div>
    </header>
  )
}

interface ActivityBarProps {
  view: ShellView
  hasProject: boolean
  problemCount: number
  features: FeatureSettings
  onSelect: (view: ShellView) => void
  onSearch: () => void
  onManageProject: () => void
  onOpenSettings: () => void
}

export function ActivityBar(props: ActivityBarProps): React.JSX.Element {
  return (
    <aside className="activitybar">
      {props.hasProject ? (
        <>
          <button
            className={`activity-item ${props.view === 'files' ? 'active' : ''}`}
            title="Explorer"
            onClick={() => props.onSelect('files')}
          >
            <Files size={19} />
          </button>
          <button className="activity-item" title="Find module" onClick={props.onSearch}>
            <Search size={19} />
          </button>
          <button
            className="activity-item"
            title="Project and versions"
            onClick={props.onManageProject}
          >
            <GitBranch size={19} />
            {props.problemCount > 0 ? (
              <span className="activity-badge" title={`${props.problemCount} problems`}>
                {props.problemCount > 99 ? '99+' : props.problemCount}
              </span>
            ) : null}
          </button>
        </>
      ) : null}
      {props.features.webSurface ? (
        <button
          className={`activity-item ${props.view === 'web' ? 'active' : ''}`}
          title="Web Surface"
          onClick={() => props.onSelect('web')}
        >
          <Globe2 size={19} />
        </button>
      ) : null}
      {props.hasProject ? (
        <button
          className={`activity-item ${props.view === 'library' ? 'active' : ''}`}
          title="Library"
          onClick={() => props.onSelect('library')}
        >
          <LayoutGrid size={19} />
        </button>
      ) : null}
      {props.hasProject ? (
        <button
          className={`activity-item ${props.view === 'ribbon' ? 'active' : ''}`}
          title="Ribbon Designer"
          onClick={() => props.onSelect('ribbon')}
        >
          <LayoutTemplate size={19} />
        </button>
      ) : null}
      {props.features.github ? (
        <button
          className={`activity-item ${props.view === 'github' ? 'active' : ''}`}
          title="Source Control"
          onClick={() => props.onSelect('github')}
        >
          <Github size={19} />
        </button>
      ) : null}
      <button
        className={`activity-item ${props.view === 'extensions' ? 'active' : ''}`}
        title="Extensions"
        onClick={() => props.onSelect('extensions')}
      >
        <Blocks size={19} />
      </button>
      <div className="spacer" />
      <button className="activity-item bottom" title="Preferences" onClick={props.onOpenSettings}>
        <Settings size={19} />
      </button>
    </aside>
  )
}
