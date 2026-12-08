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
import { useI18n } from '../i18n'

interface WelcomeProps {
  onOpen: () => void
  onOpenPath: (path: string) => void
  onShowWeb: () => void
  onOpenSettings: () => void
}

function relativeDate(
  value: number,
  t: (key: string, vars?: Record<string, string | number>) => string
): string {
  const delta = Date.now() - value
  const minutes = Math.round(delta / 60_000)
  if (minutes < 1) return t('welcome.now')
  if (minutes < 60) return t('welcome.minutes', { count: minutes })
  const hours = Math.round(minutes / 60)
  if (hours < 24) return t('welcome.hours', { count: hours })
  const days = Math.round(hours / 24)
  return days === 1 ? t('welcome.yesterday') : t('welcome.days', { count: days })
}

export function Welcome(props: WelcomeProps): React.JSX.Element {
  const { t } = useI18n()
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
          <span>{t('welcome.eyebrow')}</span>
        </div>
        <h1 className="welcome-title">
          {t('welcome.title')}
          <br />
          {t('welcome.titleSecond')}
        </h1>
        <p className="welcome-lead">{t('welcome.lead')}</p>

        <div className="welcome-actions">
          <button className="btn primary welcome-open" onClick={props.onOpen}>
            <FolderOpen size={15} /> {t('welcome.openProject')}
          </button>
          <button className="btn" onClick={props.onShowWeb}>
            <Globe2 size={14} /> Web Surface
          </button>
          <button className="btn ghost" onClick={props.onOpenSettings}>
            <Settings size={14} /> {t('welcome.settings')}
          </button>
        </div>

        <div className="welcome-features">
          <div>
            <ShieldCheck size={16} />
            <strong>{t('welcome.integrityTitle')}</strong>
            <span>{t('welcome.integrityText')}</span>
          </div>
          <div>
            <TerminalSquare size={16} />
            <strong>{t('welcome.vbeTitle')}</strong>
            <span>{t('welcome.vbeText')}</span>
          </div>
          <div>
            <Braces size={16} />
            <strong>{t('welcome.webTitle')}</strong>
            <span>{t('welcome.webText')}</span>
          </div>
        </div>

        {recent.length > 0 ? (
          <section className="welcome-recent">
            <div className="welcome-recent-head">
              <History size={14} />
              <span>{t('welcome.recent')}</span>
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
                <span className="welcome-recent-time">{relativeDate(item.openedAt, t)}</span>
                <ArrowRight size={13} />
              </button>
            ))}
          </section>
        ) : (
          <div className="welcome-hint">
            <span>{t('welcome.openShortcut')}</span>
            <span>{t('welcome.commandsShortcut')}</span>
            <span>{t('welcome.runShortcut')}</span>
          </div>
        )}
      </div>
    </div>
  )
}
