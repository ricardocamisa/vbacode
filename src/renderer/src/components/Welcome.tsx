import { useEffect, useState } from 'react'
import {
  ArrowRight,
  Braces,
  FileCode2,
  FolderOpen,
  Globe2,
  History,
  Settings,
  ShieldCheck,
  TerminalSquare
} from 'lucide-react'
import type { RecentProject } from '../../../shared/api'

interface WelcomeProps {
  onOpen: () => void
  onOpenPath: (path: string) => void
  onShowWeb: () => void
  onOpenSettings: () => void
}

function relativeDate(value: number): string {
  const delta = Date.now() - value
  const minutes = Math.round(delta / 60_000)
  if (minutes < 1) return 'agora'
  if (minutes < 60) return `há ${minutes} min`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `há ${hours} h`
  const days = Math.round(hours / 24)
  return days === 1 ? 'ontem' : `há ${days} dias`
}

export function Welcome(props: WelcomeProps): React.JSX.Element {
  const [recent, setRecent] = useState<RecentProject[]>([])

  useEffect(() => {
    void window.api.project.recent().then(setRecent)
  }, [])

  return (
    <div className="welcome">
      <div className="welcome-glow" aria-hidden="true" />
      <div className="welcome-content">
        <div className="welcome-eyebrow">
          <span className="welcome-mark">V</span>
          <span>VBA CODE · DESKTOP</span>
        </div>
        <h1 className="welcome-title">
          VBA com integridade verificável.
          <br />
          Sem depender da nuvem.
        </h1>
        <p className="welcome-lead">
          Abra um livro com VBA, edite com inteligência local, compile e execute no VBE real.
          Offline first, BYOK opcional, cada gravação validada por releitura.
        </p>

        <div className="welcome-actions">
          <button className="btn primary welcome-open" onClick={props.onOpen}>
            <FolderOpen size={15} /> Abrir projecto
          </button>
          <button className="btn" onClick={props.onShowWeb}>
            <Globe2 size={14} /> Web Surface
          </button>
          <button className="btn ghost" onClick={props.onOpenSettings}>
            <Settings size={14} /> Preferências
          </button>
        </div>

        <div className="welcome-features">
          <div>
            <ShieldCheck size={16} />
            <strong>Integridade primeiro</strong>
            <span>Releitura e backup antes de substituir o ficheiro.</span>
          </div>
          <div>
            <TerminalSquare size={16} />
            <strong>VBE real</strong>
            <span>Compila e executa macros no Excel instalado.</span>
          </div>
          <div>
            <Braces size={16} />
            <strong>Web Surface</strong>
            <span>HTML/CSS/JS ligado ao projecto, com preview isolado.</span>
          </div>
        </div>

        {recent.length > 0 ? (
          <section className="welcome-recent">
            <div className="welcome-recent-head">
              <History size={14} />
              <span>Recentes</span>
            </div>
            {recent.slice(0, 5).map((item) => (
              <button
                key={item.path}
                className="welcome-recent-row"
                onClick={() => props.onOpenPath(item.path)}
                title={item.path}
              >
                <FileCode2 size={14} />
                <span className="welcome-recent-name">{item.fileName}</span>
                <span className="welcome-recent-path">{item.path}</span>
                <span className="welcome-recent-time">{relativeDate(item.openedAt)}</span>
                <ArrowRight size={13} />
              </button>
            ))}
          </section>
        ) : (
          <div className="welcome-hint">
            <span>Ctrl+O abrir</span>
            <span>Ctrl+Shift+P comandos</span>
            <span>F5 compilar e executar</span>
          </div>
        )}
      </div>
    </div>
  )
}
