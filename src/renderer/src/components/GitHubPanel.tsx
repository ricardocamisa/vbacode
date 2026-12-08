import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle,
  Check,
  ExternalLink,
  GitBranch,
  GitCommit,
  GitPullRequest as Github,
  KeyRound,
  Link2,
  LogOut,
  RefreshCw,
  Search,
  Upload
} from 'lucide-react'
import type { GitHubRepository, GitHubUser, SourceControlStatus } from '../../../shared/api'
import { useI18n } from '../i18n'

interface GitHubPanelProps {
  projectPath: string | null
  onNotify: (text: string, kind?: 'error' | 'info') => void
}

function statusLabel(status: string): string {
  const code = status.trim()
  if (code === '??') return 'untracked'
  if (code.includes('U') || code === 'AA' || code === 'DD') return 'conflict'
  if (code.startsWith('R')) return 'renamed'
  if (code.startsWith('A')) return 'added'
  if (code.startsWith('D')) return 'deleted'
  return 'modified'
}

export function GitHubPanel(props: GitHubPanelProps): React.JSX.Element {
  const { t } = useI18n()
  const [connected, setConnected] = useState(false)
  const [user, setUser] = useState<GitHubUser | null>(null)
  const [token, setToken] = useState('')
  const [repositories, setRepositories] = useState<GitHubRepository[]>([])
  const [repoFilter, setRepoFilter] = useState('')
  const [source, setSource] = useState<SourceControlStatus | null>(null)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const refreshGitHub = useCallback(async (): Promise<void> => {
    try {
      const status = await window.api.github.status()
      setConnected(status.connected)
      setUser(status.user)
      if (status.connected) {
        setRepositories(await window.api.github.repositories())
      } else {
        setRepositories([])
      }
    } catch (reason) {
      setError((reason as Error).message)
    }
  }, [])

  const refreshSource = useCallback(async (): Promise<void> => {
    if (!props.projectPath) {
      setSource(null)
      return
    }
    try {
      setSource(await window.api.github.repoStatus(props.projectPath))
    } catch (reason) {
      setError((reason as Error).message)
    }
  }, [props.projectPath])

  useEffect(() => {
    queueMicrotask(() => {
      void refreshGitHub()
    })
  }, [refreshGitHub])

  useEffect(() => {
    queueMicrotask(() => {
      void refreshSource()
    })
  }, [refreshSource])

  const filteredRepositories = useMemo(() => {
    const query = repoFilter.trim().toLowerCase()
    return repositories
      .filter((repo) => !query || repo.fullName.toLowerCase().includes(query))
      .slice(0, 20)
  }, [repositories, repoFilter])

  const connect = async (): Promise<void> => {
    if (!token.trim()) return
    setBusy(true)
    setError(null)
    try {
      const status = await window.api.github.setToken(token)
      setConnected(status.connected)
      setUser(status.user)
      setToken('')
      await refreshGitHub()
      props.onNotify(`GitHub: @${status.user?.login ?? ''}`, 'info')
    } catch (reason) {
      setError((reason as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const disconnect = async (): Promise<void> => {
    setBusy(true)
    try {
      await window.api.github.clearToken()
      setConnected(false)
      setUser(null)
      setRepositories([])
      props.onNotify('GitHub disconnected.', 'info')
    } catch (reason) {
      setError((reason as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const commit = async (alsoPush: boolean): Promise<void> => {
    if (!props.projectPath) return
    setBusy(true)
    setError(null)
    try {
      await window.api.github.commit(props.projectPath, message)
      setMessage('')
      props.onNotify(t('github.committed'), 'info')
      if (alsoPush) {
        const output = await window.api.github.push(props.projectPath)
        props.onNotify(output || t('github.pushed'), 'info')
      }
      await refreshSource()
    } catch (reason) {
      setError((reason as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="github-view">
      <header className="extensions-head">
        <div>
          <span className="eyebrow">
            <Github size={13} /> VBA CODE
          </span>
          <h1>{t('github.title')}</h1>
          <p>{t('github.subtitle')}</p>
        </div>
        <button className="btn small" onClick={() => void refreshGitHub()} disabled={busy}>
          <RefreshCw size={13} /> {t('common.refresh')}
        </button>
      </header>

      {error ? (
        <div className="extension-error">
          <span>{error}</span>
          <button className="btn tiny" onClick={() => setError(null)}>
            {t('common.close')}
          </button>
        </div>
      ) : null}

      {!connected ? (
        <section className="github-connect">
          <div className="github-connect-icon">
            <Github size={30} />
          </div>
          <div>
            <h2>{t('github.connectTitle')}</h2>
            <p>{t('github.connectText')}</p>
            <div className="github-token-row">
              <KeyRound size={15} />
              <input
                type="password"
                value={token}
                onChange={(event) => setToken(event.target.value)}
                placeholder={t('github.tokenPlaceholder')}
                autoComplete="off"
                spellCheck={false}
              />
              <button
                className="btn primary"
                onClick={() => void connect()}
                disabled={busy || !token.trim()}
              >
                {t('github.connect')}
              </button>
            </div>
            <a
              className="github-help-link"
              href="https://github.com/settings/tokens"
              onClick={(event) => {
                event.preventDefault()
                void window.api.github.openUrl('https://github.com/settings/tokens')
              }}
            >
              github.com/settings/tokens <ExternalLink size={12} />
            </a>
          </div>
        </section>
      ) : (
        <>
          <section className="github-account">
            <img src={user?.avatarUrl} alt="" />
            <div className="github-account-main">
              <strong>{user?.name || user?.login}</strong>
              <span>{t('github.connectedAs', { login: user?.login ?? '' })}</span>
            </div>
            <a
              className="btn tiny"
              href={user?.htmlUrl ?? 'https://github.com'}
              onClick={(event) => {
                event.preventDefault()
                if (user?.htmlUrl) void window.api.github.openUrl(user.htmlUrl)
              }}
            >
              <ExternalLink size={12} /> GitHub
            </a>
            <button className="btn tiny ghost" onClick={() => void disconnect()} disabled={busy}>
              <LogOut size={12} /> {t('github.disconnect')}
            </button>
          </section>

          <section className="github-section">
            <div className="section-title">
              <h2>{t('github.repositories')}</h2>
            </div>
            <div className="github-search">
              <Search size={14} />
              <input
                value={repoFilter}
                onChange={(event) => setRepoFilter(event.target.value)}
                placeholder={t('common.search')}
              />
            </div>
            {filteredRepositories.length === 0 ? (
              <p className="muted">{t('github.noRepositories')}</p>
            ) : (
              <div className="github-repos">
                {filteredRepositories.map((repo) => (
                  <button
                    className="github-repo-row"
                    key={repo.fullName}
                    onClick={() => void window.api.github.openUrl(repo.htmlUrl)}
                  >
                    <Github size={14} />
                    <span className="github-repo-name">{repo.fullName}</span>
                    {repo.private ? <span className="repo-tag">private</span> : null}
                    <span className="github-repo-branch">
                      <GitBranch size={11} /> {repo.defaultBranch}
                    </span>
                    <ExternalLink size={12} />
                  </button>
                ))}
              </div>
            )}
          </section>

          <section className="github-section">
            <div className="section-title with-action">
              <div>
                <h2>{t('github.repoTitle')}</h2>
                {source?.root ? <p className="mono-path">{source.root}</p> : null}
              </div>
              <button className="btn tiny" onClick={() => void refreshSource()} disabled={busy}>
                <RefreshCw size={12} /> {t('common.refresh')}
              </button>
            </div>

            {!props.projectPath ? (
              <p className="muted">{t('common.noProject')}</p>
            ) : !source ? (
              <p className="muted">{t('common.loading')}</p>
            ) : !source.gitAvailable ? (
              <div className="github-warning">
                <AlertTriangle size={16} /> {t('github.noGit')}
              </div>
            ) : !source.isRepo ? (
              <div className="github-warning">
                <AlertTriangle size={16} /> {t('github.noRepo')}
              </div>
            ) : (
              <>
                <div className="github-repo-summary">
                  <span>
                    <GitBranch size={13} /> {source.branch || '—'}
                  </span>
                  {source.ahead > 0 || source.behind > 0 ? (
                    <span>
                      {t('github.aheadBehind', { ahead: source.ahead, behind: source.behind })}
                    </span>
                  ) : null}
                  {source.remoteUrl ? (
                    <span className="github-remote" title={source.remoteUrl}>
                      <Link2 size={12} />{' '}
                      {source.remoteUrl.replace(/^.*github\.com[:/]/, 'github.com/')}
                    </span>
                  ) : null}
                </div>

                <div className="github-change-head">
                  <h3>{t('github.changes')}</h3>
                  <span className="count-pill">{source.changes.length}</span>
                </div>
                {source.changes.length === 0 ? (
                  <p className="muted">{t('github.noChanges')}</p>
                ) : (
                  <div className="github-changes">
                    {source.changes.slice(0, 60).map((change) => (
                      <div className="github-change-row" key={`${change.status}:${change.path}`}>
                        <span className={`git-status git-${statusLabel(change.status)}`}>
                          {change.status}
                        </span>
                        <span className="mono-path">{change.path}</span>
                        <span className="git-change-label">
                          {t(`git.${statusLabel(change.status)}`)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                <div className="github-commit-box">
                  <textarea
                    value={message}
                    onChange={(event) => setMessage(event.target.value)}
                    placeholder={t('github.commitPlaceholder')}
                    rows={2}
                    maxLength={200}
                  />
                  <div className="github-commit-actions">
                    <button
                      className="btn"
                      onClick={() => void commit(false)}
                      disabled={busy || !message.trim() || source.changes.length === 0}
                    >
                      <GitCommit size={14} /> {t('github.commit')}
                    </button>
                    <button
                      className="btn primary"
                      onClick={() => void commit(true)}
                      disabled={busy || !message.trim() || source.changes.length === 0}
                    >
                      <Upload size={14} /> {t('github.push')}
                    </button>
                  </div>
                </div>

                <div className="github-commits">
                  <h3>{t('github.commits')}</h3>
                  {source.commits.length === 0 ? (
                    <p className="muted">{t('github.noCommits')}</p>
                  ) : (
                    source.commits.map((entry) => (
                      <div className="github-commit-row" key={entry.hash}>
                        <Check size={12} />
                        <span className="github-commit-hash">{entry.hash}</span>
                        <span>{entry.subject}</span>
                        <span className="github-commit-date">{entry.relativeDate}</span>
                      </div>
                    ))
                  )}
                </div>
              </>
            )}
          </section>
        </>
      )}
    </div>
  )
}
