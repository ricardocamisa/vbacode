import { useEffect, useState } from 'react'
import {
  AlertCircle,
  BookOpen,
  Braces,
  FolderOpen,
  LayoutPanelLeft,
  Minus,
  Moon,
  Save,
  Settings,
  Sparkles,
  Square,
  Sun,
  X,
  Files
} from 'lucide-react'

interface TitlebarProps {
  fileName: string | null
  dirtyCount: number
  aiOpen: boolean
  theme: 'dark' | 'light' | 'system'
  onOpen: () => void
  onSave: () => void
  onToggleAi: () => void
  onOpenSettings: () => void
  onToggleTheme: () => void
  onManageProject: () => void
}

export function Titlebar(props: TitlebarProps): React.JSX.Element {
  const [maximized, setMaximized] = useState(false)

  useEffect(() => window.api.window.subscribeWindowState(setMaximized), [])

  return (
    <header className="titlebar">
      <div className="brand">
        <span className="brand-mark">VB</span>
        <span>VBA Code</span>
      </div>
      {props.fileName ? (
        <div className="file-name" title={props.fileName}>
          {props.fileName}
          {props.dirtyCount > 0 ? ` • ${props.dirtyCount} por guardar` : ''}
        </div>
      ) : null}
      <div className="spacer" />
      <div className="actions">
        <button className="icon-btn" title="Abrir projecto (Ctrl+O)" onClick={props.onOpen}>
          <FolderOpen size={15} />
        </button>
        <button
          className="icon-btn"
          title="Guardar (Ctrl+S)"
          onClick={props.onSave}
          disabled={props.dirtyCount === 0}
        >
          <Save size={15} />
        </button>
        <button className="icon-btn" title="Gerir projecto" onClick={props.onManageProject}>
          <Files size={15} />
        </button>
        <button className="icon-btn" title="Alternar tema" onClick={props.onToggleTheme}>
          {props.theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
        </button>
        <button
          className={`icon-btn ${props.aiOpen ? 'active' : ''}`}
          title="Assistente VBA (IA)"
          onClick={props.onToggleAi}
        >
          <Sparkles size={15} />
        </button>
        <button className="icon-btn" title="Preferências" onClick={props.onOpenSettings}>
          <Settings size={15} />
        </button>
      </div>
      <div className="window-controls">
        <button title="Minimizar" onClick={() => void window.api.window.minimize()}>
          <Minus size={14} />
        </button>
        <button
          title={maximized ? 'Restaurar' : 'Maximizar'}
          onClick={() => void window.api.window.toggleMaximize()}
        >
          {maximized ? <Square size={12} /> : <Square size={13} />}
        </button>
        <button className="close" title="Fechar" onClick={() => void window.api.window.close()}>
          <X size={15} />
        </button>
      </div>
    </header>
  )
}

interface ActivityBarProps {
  view: 'files' | 'library' | 'ribbon' | 'problems' | 'ai'
  problemCount: number
  aiEnabled: boolean
  onSelect: (view: 'files' | 'library' | 'ribbon' | 'problems' | 'ai') => void
}

export function ActivityBar(props: ActivityBarProps): React.JSX.Element {
  return (
    <aside className="activitybar">
      <button
        className={`icon-btn ${props.view === 'files' ? 'active' : ''}`}
        title="Explorador de módulos"
        onClick={() => props.onSelect('files')}
      >
        <LayoutPanelLeft size={17} />
      </button>
      <button
        className={`icon-btn ${props.view === 'library' ? 'active' : ''}`}
        title="Biblioteca de snippets e templates"
        onClick={() => props.onSelect('library')}
      >
        <BookOpen size={17} />
      </button>
      <button
        className={`icon-btn ${props.view === 'ribbon' ? 'active' : ''}`}
        title="Designer RibbonX"
        onClick={() => props.onSelect('ribbon')}
      >
        <Braces size={17} />
      </button>
      <div className="icon-wrap">
        <button
          className={`icon-btn ${props.view === 'problems' ? 'active' : ''}`}
          title="Problemas"
          onClick={() => props.onSelect('problems')}
        >
          <AlertCircle size={17} />
        </button>
        {props.problemCount > 0 ? (
          <span className="badge">{props.problemCount > 99 ? '99+' : props.problemCount}</span>
        ) : null}
      </div>
      <button
        className={`icon-btn ${props.view === 'ai' ? 'active' : ''}`}
        title={props.aiEnabled ? 'Assistente IA' : 'Assistente IA (requer configuração)'}
        onClick={() => props.onSelect('ai')}
      >
        <Sparkles size={17} />
      </button>
      <div className="spacer" />
    </aside>
  )
}
