import { useEffect, useMemo, useState } from 'react'
import {
  Blocks,
  CheckCircle2,
  Download,
  FileCode2,
  GitPullRequest as Github,
  Globe2,
  GraduationCap,
  Package,
  RefreshCw,
  Sparkles,
  Trash2,
  X
} from 'lucide-react'
import type {
  FeatureSettings,
  InstalledExtension,
  SkillContent,
  SkillInfo
} from '../../../shared/api'
import { useI18n } from '../i18n'

type TabId = 'features' | 'developer' | 'skills'

interface ExtensionsPanelProps {
  features: FeatureSettings
  onFeatureChange: (patch: Partial<FeatureSettings>) => Promise<void>
  onOpenWeb: () => void
  onOpenGithub: () => void
  onNotify: (text: string, kind?: 'error' | 'info') => void
}

function FeatureCard(props: {
  icon: React.ReactNode
  title: string
  description: string
  installed: boolean
  installedText: string
  notInstalledText: string
  onInstall: () => void
  onUninstall: () => void
  onOpen?: () => void
}): React.JSX.Element {
  const { t } = useI18n()
  return (
    <article className={`feature-card ${props.installed ? 'installed' : ''}`}>
      <div className="feature-card-icon">{props.icon}</div>
      <div className="feature-card-body">
        <div className="feature-card-head">
          <h3>{props.title}</h3>
          <span className={`feature-badge ${props.installed ? 'on' : ''}`}>
            {props.installed ? (
              <>
                <CheckCircle2 size={12} /> {t('common.installed')}
              </>
            ) : (
              t('common.optional')
            )}
          </span>
        </div>
        <p>{props.description}</p>
        <p className="feature-card-status">
          {props.installed ? props.installedText : props.notInstalledText}
        </p>
      </div>
      <div className="feature-card-actions">
        {props.installed ? (
          <>
            {props.onOpen ? (
              <button className="btn small" onClick={props.onOpen}>
                {t('common.open')}
              </button>
            ) : null}
            <button className="btn small ghost" onClick={props.onUninstall}>
              {t('common.uninstall')}
            </button>
          </>
        ) : (
          <button className="btn small primary" onClick={props.onInstall}>
            <Download size={13} /> {t('common.install')}
          </button>
        )}
      </div>
    </article>
  )
}

export function ExtensionsPanel(props: ExtensionsPanelProps): React.JSX.Element {
  const { t } = useI18n()
  const [tab, setTab] = useState<TabId>('features')
  const [extensions, setExtensions] = useState<InstalledExtension[]>([])
  const [skills, setSkills] = useState<SkillInfo[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [viewing, setViewing] = useState<SkillContent | null>(null)

  const refresh = async (): Promise<void> => {
    setBusy(true)
    setError(null)
    try {
      const [nextExtensions, nextSkills] = await Promise.all([
        window.api.extensions.list(),
        window.api.skills.list()
      ])
      setExtensions(nextExtensions)
      setSkills(nextSkills)
    } catch (reason) {
      setError((reason as Error).message)
    } finally {
      setBusy(false)
    }
  }

  useEffect(() => {
    queueMicrotask(() => {
      void refresh()
    })
  }, [])

  const totals = useMemo(
    () => ({
      commands: extensions.reduce(
        (sum, item) => sum + (item.manifest.contributes?.commands?.length ?? 0),
        0
      ),
      snippets: extensions.reduce(
        (sum, item) => sum + (item.manifest.contributes?.snippets?.length ?? 0),
        0
      ),
      templates: extensions.reduce(
        (sum, item) => sum + (item.manifest.contributes?.templates?.length ?? 0),
        0
      )
    }),
    [extensions]
  )

  const installExtension = async (): Promise<void> => {
    setBusy(true)
    setError(null)
    try {
      const result = await window.api.extensions.installFolder()
      if (result) {
        props.onNotify(
          `${t('extensions.installWarnings')} ${result.extension.manifest.name} ${result.extension.manifest.version}`,
          'info'
        )
        await refresh()
        window.dispatchEvent(new Event('vbacode:extensions-changed'))
      }
    } catch (reason) {
      setError((reason as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const installSkill = async (): Promise<void> => {
    setBusy(true)
    setError(null)
    try {
      const result = await window.api.skills.installFolder()
      if (result) {
        props.onNotify(`${t('skills.installedWarnings')} ${result.skill.name}`, 'info')
        await refresh()
        window.dispatchEvent(new Event('vbacode:skills-changed'))
      }
    } catch (reason) {
      setError((reason as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const toggleExtension = async (extension: InstalledExtension): Promise<void> => {
    try {
      await window.api.extensions.setEnabled(extension.manifest.id, !extension.enabled)
      await refresh()
      window.dispatchEvent(new Event('vbacode:extensions-changed'))
    } catch (reason) {
      setError((reason as Error).message)
    }
  }

  const removeExtension = async (extension: InstalledExtension): Promise<void> => {
    if (!window.confirm(`${t('extensions.removeConfirm')}\n${extension.manifest.name}`)) return
    try {
      await window.api.extensions.remove(extension.manifest.id)
      await refresh()
      window.dispatchEvent(new Event('vbacode:extensions-changed'))
    } catch (reason) {
      setError((reason as Error).message)
    }
  }

  const toggleSkill = async (skill: SkillInfo): Promise<void> => {
    try {
      await window.api.skills.setEnabled(skill.id, !skill.enabled)
      await refresh()
      window.dispatchEvent(new Event('vbacode:skills-changed'))
    } catch (reason) {
      setError((reason as Error).message)
    }
  }

  const removeSkill = async (skill: SkillInfo): Promise<void> => {
    if (!window.confirm(`${t('skills.removeConfirm')}\n${skill.name}`)) return
    try {
      await window.api.skills.remove(skill.id)
      await refresh()
      window.dispatchEvent(new Event('vbacode:skills-changed'))
    } catch (reason) {
      setError((reason as Error).message)
    }
  }

  const viewSkill = async (skill: SkillInfo): Promise<void> => {
    try {
      setViewing(await window.api.skills.read(skill.id))
    } catch (reason) {
      setError((reason as Error).message)
    }
  }

  const updateFeature = async (patch: Partial<FeatureSettings>): Promise<void> => {
    try {
      await props.onFeatureChange(patch)
    } catch (reason) {
      setError((reason as Error).message)
    }
  }

  return (
    <div className="extensions-view">
      <header className="extensions-head">
        <div>
          <span className="eyebrow">
            <Blocks size={13} /> VBA CODE
          </span>
          <h1>{t('extensions.title')}</h1>
          <p>{t('extensions.subtitle')}</p>
        </div>
        <button className="btn small" onClick={() => void refresh()} disabled={busy}>
          <RefreshCw size={13} /> {t('common.refresh')}
        </button>
      </header>

      <div className="extensions-tabs" role="tablist">
        <button
          className={tab === 'features' ? 'active' : ''}
          onClick={() => setTab('features')}
          role="tab"
        >
          <Sparkles size={14} /> {t('extensions.features')}
        </button>
        <button
          className={tab === 'developer' ? 'active' : ''}
          onClick={() => setTab('developer')}
          role="tab"
        >
          <Package size={14} /> {t('extensions.developer')}
        </button>
        <button
          className={tab === 'skills' ? 'active' : ''}
          onClick={() => setTab('skills')}
          role="tab"
        >
          <GraduationCap size={14} /> {t('extensions.skills')}
          {skills.length > 0 ? <span className="count-pill">{skills.length}</span> : null}
        </button>
      </div>

      {error ? (
        <div className="extension-error">
          <span>{error}</span>
          <button
            className="icon-btn"
            onClick={() => setError(null)}
            aria-label={t('common.close')}
          >
            <X size={14} />
          </button>
        </div>
      ) : null}

      {tab === 'features' ? (
        <section className="extensions-section">
          <div className="section-title">
            <h2>{t('extensions.featuresTitle')}</h2>
            <p>{t('extensions.featuresHint')}</p>
          </div>
          <div className="feature-grid">
            <FeatureCard
              icon={<Globe2 size={20} />}
              title={t('extensions.webTitle')}
              description={t('extensions.webText')}
              installed={props.features.webSurface}
              installedText={t('extensions.webInstalled')}
              notInstalledText={t('extensions.webNotInstalled')}
              onInstall={() => void updateFeature({ webSurface: true })}
              onUninstall={() => void updateFeature({ webSurface: false })}
              onOpen={props.onOpenWeb}
            />
            <FeatureCard
              icon={<Github size={20} />}
              title={t('extensions.githubTitle')}
              description={t('extensions.githubText')}
              installed={props.features.github}
              installedText={t('extensions.githubInstalled')}
              notInstalledText={t('extensions.githubNotInstalled')}
              onInstall={() => void updateFeature({ github: true })}
              onUninstall={() => void updateFeature({ github: false })}
              onOpen={props.onOpenGithub}
            />
          </div>
          <div className="extension-note">
            <Sparkles size={15} />
            <span>
              {t('extensions.developerHint')} {t('extensions.commands', { count: totals.commands })}
              , {t('extensions.snippets', { count: totals.snippets })},{' '}
              {t('extensions.templates', { count: totals.templates })}.
            </span>
          </div>
        </section>
      ) : null}

      {tab === 'developer' ? (
        <section className="extensions-section">
          <div className="section-title with-action">
            <div>
              <h2>{t('extensions.developerTitle')}</h2>
              <p>{t('extensions.developerHint')}</p>
            </div>
            <button
              className="btn small primary"
              onClick={() => void installExtension()}
              disabled={busy}
            >
              <Download size={13} /> {t('extensions.installFolder')}
            </button>
          </div>
          {extensions.length === 0 ? (
            <div className="extensions-empty">
              <Package size={28} />
              <span>{t('extensions.empty')}</span>
            </div>
          ) : (
            <div className="extension-list">
              {extensions.map((extension) => (
                <article
                  className={`extension-row ${extension.enabled ? '' : 'disabled'}`}
                  key={extension.manifest.id}
                >
                  <div className="extension-icon">
                    <Package size={18} />
                  </div>
                  <div className="extension-main">
                    <div className="extension-name-line">
                      <strong>{extension.manifest.name}</strong>
                      <span className="extension-version">v{extension.manifest.version}</span>
                      {extension.manifest.publisher ? (
                        <span className="extension-publisher">{extension.manifest.publisher}</span>
                      ) : null}
                    </div>
                    {extension.manifest.description ? (
                      <p>{extension.manifest.description}</p>
                    ) : null}
                    <div className="extension-meta">
                      <span>{t('extensions.manifest')}</span>
                      <span>
                        {t('extensions.commands', {
                          count: extension.manifest.contributes?.commands?.length ?? 0
                        })}
                      </span>
                      <span>
                        {t('extensions.snippets', {
                          count: extension.manifest.contributes?.snippets?.length ?? 0
                        })}
                      </span>
                      <span>
                        {t('extensions.templates', {
                          count: extension.manifest.contributes?.templates?.length ?? 0
                        })}
                      </span>
                    </div>
                  </div>
                  <div className="extension-actions">
                    <button className="btn tiny" onClick={() => void toggleExtension(extension)}>
                      {extension.enabled ? t('common.disable') : t('common.enable')}
                    </button>
                    <button
                      className="icon-btn danger"
                      onClick={() => void removeExtension(extension)}
                      title={t('common.remove')}
                      aria-label={t('common.remove')}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      ) : null}

      {tab === 'skills' ? (
        <section className="extensions-section">
          <div className="section-title with-action">
            <div>
              <h2>{t('skills.title')}</h2>
              <p>{t('skills.subtitle')}</p>
            </div>
            <button
              className="btn small primary"
              onClick={() => void installSkill()}
              disabled={busy}
            >
              <Download size={13} /> {t('skills.install')}
            </button>
          </div>
          <div className="extension-note">
            <GraduationCap size={15} />
            <span>
              {t('skills.hint')} {t('skills.enabledContext')}
            </span>
          </div>
          {skills.length === 0 ? (
            <div className="extensions-empty">
              <GraduationCap size={28} />
              <span>{t('skills.empty')}</span>
            </div>
          ) : (
            <div className="extension-list">
              {skills.map((skill) => (
                <article
                  className={`extension-row ${skill.enabled ? '' : 'disabled'}`}
                  key={skill.id}
                >
                  <div className="extension-icon skill">
                    <GraduationCap size={18} />
                  </div>
                  <div className="extension-main">
                    <div className="extension-name-line">
                      <strong>{skill.name}</strong>
                      <span className="extension-version">{t('skills.context')}</span>
                    </div>
                    <p>{skill.description}</p>
                  </div>
                  <div className="extension-actions">
                    <button className="btn tiny" onClick={() => void viewSkill(skill)}>
                      <FileCode2 size={12} /> {t('skills.view')}
                    </button>
                    <button className="btn tiny" onClick={() => void toggleSkill(skill)}>
                      {skill.enabled ? t('common.disable') : t('common.enable')}
                    </button>
                    <button
                      className="icon-btn danger"
                      onClick={() => void removeSkill(skill)}
                      title={t('common.remove')}
                      aria-label={t('common.remove')}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      ) : null}

      {viewing ? (
        <div className="modal-backdrop" onMouseDown={() => setViewing(null)}>
          <div className="modal skill-modal" onMouseDown={(event) => event.stopPropagation()}>
            <header className="modal-head">
              <div>
                <h2>{viewing.name}</h2>
                <span className="modal-sub">{t('skills.view')}</span>
              </div>
              <button
                className="icon-btn"
                onClick={() => setViewing(null)}
                aria-label={t('common.close')}
              >
                <X size={16} />
              </button>
            </header>
            <pre className="skill-content">{viewing.content}</pre>
          </div>
        </div>
      ) : null}
    </div>
  )
}
