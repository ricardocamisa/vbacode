import { useEffect, useMemo, useState } from 'react'
import {
  ArrowUp,
  Braces,
  Copy,
  FileCode2,
  HelpCircle,
  Settings2,
  Sparkles,
  Square,
  Wand2
} from 'lucide-react'
import type { SettingsSnapshot } from '../../../shared/api'
import type { Diagnostic } from '../../../core/vba/analysis/diagnostics'
import type { VbaModule } from '../../../core/vba/model'
import { useAi } from '../hooks/useAi'
import type { WebContextFile } from './WebSurface'

interface AiPanelProps {
  snapshot: SettingsSnapshot
  module: VbaModule | null
  diagnostics: Diagnostic[]
  webFiles?: WebContextFile[] | null
  onOpenSettings: () => void
}

const WEB_CONTEXT_LIMIT = 120_000

function buildWebContext(files: WebContextFile[]): string {
  if (files.length === 0) return ''
  let remaining = WEB_CONTEXT_LIMIT
  let truncated = false
  const blocks: string[] = []
  for (const file of files) {
    if (remaining <= 0) {
      truncated = true
      break
    }
    const content =
      file.content.length > remaining ? file.content.slice(0, remaining) : file.content
    if (content.length < file.content.length) truncated = true
    remaining -= content.length
    blocks.push(`--- ${file.path} ---\n${content}`)
  }
  return `${blocks.join('\n\n')}${truncated ? '\n\n[contexto web truncado]' : ''}`
}

function RichText({ content }: { content: string }): React.JSX.Element {
  const parts = useMemo(() => content.split(/```/), [content])
  return (
    <div>
      {parts.map((part, index) => {
        if (index % 2 === 1) {
          const code = part.replace(/^[a-zA-Z0-9]*\n/, '')
          return (
            <div key={index} className="ai-code-wrap">
              <button
                className="icon-btn ai-copy"
                title="Copy code"
                onClick={() => void navigator.clipboard.writeText(code)}
              >
                <Copy size={12} />
              </button>
              <pre className="ai-code">{code}</pre>
            </div>
          )
        }
        return part.trim() ? (
          <p key={index} className="ai-paragraph">
            {part}
          </p>
        ) : null
      })}
    </div>
  )
}

const QUICK_ACTIONS: Array<{ action: string; label: string; icon: React.JSX.Element }> = [
  { action: 'explicar', label: 'Explain', icon: <HelpCircle size={13} /> },
  { action: 'refactor', label: 'Refactor', icon: <Braces size={13} /> },
  { action: 'documentar', label: 'Document', icon: <FileCode2 size={13} /> }
]

export function AiPanel(props: AiPanelProps): React.JSX.Element {
  const { settings } = props.snapshot
  const provider = props.snapshot.providers.find((item) => item.id === settings.ai.provider)
  const [input, setInput] = useState('')
  const [skillsContext, setSkillsContext] = useState('')
  const webContext = props.webFiles ? buildWebContext(props.webFiles) : ''
  useEffect(() => {
    if (!settings.features.skills) {
      queueMicrotask(() => setSkillsContext(''))
      return
    }
    const load = (): void => {
      void window.api.skills
        .context()
        .then(setSkillsContext)
        .catch(() => setSkillsContext(''))
    }
    load()
    window.addEventListener('vbacode:skills-changed', load)
    return () => window.removeEventListener('vbacode:skills-changed', load)
  }, [settings.features.skills])
  const context =
    props.module || webContext || skillsContext
      ? {
          moduleName: props.module?.name ?? 'Project context',
          kind: props.module?.kind ?? 'web',
          code: [props.module?.content, webContext, skillsContext].filter(Boolean).join('\n\n'),
          diagnostics: props.diagnostics.map(
            (item) => `${item.severity.toUpperCase()} L${item.range.start.line}: ${item.message}`
          )
        }
      : null
  const ai = useAi(settings, context)
  const hasKey = provider?.hasKey ?? false
  const quotaLeft = Math.max(0, settings.ai.monthlyQuotaTokens - settings.ai.usedTokens)

  const submit = async (): Promise<void> => {
    const text = input.trim()
    if (!text || ai.sending || !context) return
    setInput('')
    await ai.send(text)
  }

  return (
    <aside className="ai-panel">
      <div className="ai-header">
        <span className="ai-orb">
          <Sparkles size={14} />
        </span>
        <span className="ai-title">AI Assistant</span>
        <div className="spacer" />
        <button className="icon-btn ai-settings" title="AI settings" onClick={props.onOpenSettings}>
          <Settings2 size={14} />
        </button>
      </div>

      {!hasKey ? (
        <div className="ai-gate">
          <span className="ai-orb large">
            <Sparkles size={18} />
          </span>
          <strong>AI is optional.</strong>
          <p>
            Configure an API key to enable explanations, refactoring and documentation. The key
            stays in the main process, encrypted by the operating system. The editor remains fully
            functional without AI.
          </p>
          <button className="btn primary" onClick={props.onOpenSettings}>
            Configure AI
          </button>
        </div>
      ) : (
        <>
          <div className="ai-quick">
            <span className="ai-section-label">Quick actions</span>
            <div className="ai-quick-grid">
              {QUICK_ACTIONS.map((item) => (
                <button
                  key={item.action}
                  className="ai-action"
                  disabled={ai.sending || !context}
                  onClick={() => void ai.send('', item.action)}
                >
                  {item.icon}
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          <div className="ai-body">
            {ai.messages.length === 0 ? (
              <div className="ai-empty">
                <Wand2 size={17} />
                <p>
                  Ask about <strong>{props.module?.name ?? 'the active module'}</strong>. The active
                  module and its diagnostics are sent only when you submit a request.
                </p>
              </div>
            ) : null}
            {ai.messages.map((entry) => (
              <div
                key={entry.id}
                className={`ai-message ${entry.role} ${entry.error ? 'error' : ''}`}
              >
                {entry.role === 'assistant' ? (
                  <div className="ai-author">
                    <span className="ai-author-mark">
                      <Sparkles size={10} />
                    </span>
                    VBACODE AI
                    {entry.streaming ? <span className="ai-streaming"> · responding…</span> : null}
                  </div>
                ) : null}
                <div className="ai-bubble">
                  {entry.content ? (
                    <RichText content={entry.content} />
                  ) : entry.streaming ? (
                    '…'
                  ) : (
                    ''
                  )}
                </div>
              </div>
            ))}
          </div>

          <form
            className="ai-compose"
            onSubmit={(event) => {
              event.preventDefault()
              void submit()
            }}
          >
            <textarea
              value={input}
              onChange={(event) => setInput(event.target.value)}
              placeholder={
                context ? 'Ask, search, or make anything…' : 'Open a module to use the assistant.'
              }
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.shiftKey) {
                  event.preventDefault()
                  void submit()
                }
              }}
            />
            <div className="ai-compose-bar">
              <span
                className="ai-chip"
                title={`${provider?.label ?? 'AI'} · ${settings.ai.model} · ${quotaLeft.toLocaleString('pt-PT')} tokens left`}
              >
                <Sparkles size={11} /> Auto
              </span>
              <span className="ai-chip">
                <Braces size={11} /> {props.module ? 'Active module' : 'No context'}
              </span>
              {ai.sending ? (
                <button type="button" className="ai-send stop" onClick={() => void ai.stop()}>
                  <Square size={12} />
                </button>
              ) : (
                <button
                  type="submit"
                  className="ai-send"
                  disabled={!context || !input.trim()}
                  title="Send"
                >
                  <ArrowUp size={15} />
                </button>
              )}
            </div>
            {ai.lastError ? <span className="ai-error">{ai.lastError}</span> : null}
          </form>
        </>
      )}
    </aside>
  )
}
