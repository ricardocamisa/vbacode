import { useMemo, useState } from 'react'
import { Copy, Send, Sparkles, Square, X } from 'lucide-react'
import type { SettingsSnapshot } from '../../../shared/api'
import type { Diagnostic } from '../../../core/vba/analysis/diagnostics'
import type { VbaModule } from '../../../core/vba/model'
import { useAi } from '../hooks/useAi'

interface AiPanelProps {
  snapshot: SettingsSnapshot
  module: VbaModule | null
  diagnostics: Diagnostic[]
  onClose: () => void
  onOpenSettings: () => void
}

function RichText({ content }: { content: string }): React.JSX.Element {
  const parts = useMemo(() => content.split(/```/), [content])
  return (
    <div>
      {parts.map((part, index) => {
        if (index % 2 === 1) {
          const code = part.replace(/^[a-zA-Z0-9]*\n/, '')
          return (
            <div key={index} style={{ position: 'relative' }}>
              <button
                className="icon-btn"
                style={{ position: 'absolute', right: 4, top: 4 }}
                title="Copiar código"
                onClick={() => void navigator.clipboard.writeText(code)}
              >
                <Copy size={12} />
              </button>
              <pre className="ai-code">{code}</pre>
            </div>
          )
        }
        return part.trim() ? (
          <p key={index} style={{ margin: '0 0 8px' }}>
            {part}
          </p>
        ) : null
      })}
    </div>
  )
}

export function AiPanel(props: AiPanelProps): React.JSX.Element {
  const { settings } = props.snapshot
  const provider = props.snapshot.providers.find((item) => item.id === settings.ai.provider)
  const [input, setInput] = useState('')
  const context = props.module
    ? {
        moduleName: props.module.name,
        kind: props.module.kind,
        code: props.module.content,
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
        <Sparkles size={15} style={{ color: 'var(--primary)' }} />
        <span className="title">Assistente VBA</span>
        <span className="pill">{settings.plan === 'premium' ? 'Premium' : 'BYOK'}</span>
        <div className="spacer" />
        <button className="icon-btn" title="Preferências de IA" onClick={props.onOpenSettings}>
          <Sparkles size={14} />
        </button>
        <button className="icon-btn" title="Fechar" onClick={props.onClose}>
          <X size={14} />
        </button>
      </div>

      {!hasKey ? (
        <div className="ai-gate">
          <strong>IA opcional.</strong>
          <p>
            Configure uma chave API para activar explicações, geração de código, correcção e
            documentação. A chave fica no processo principal, encriptada pelo sistema. O editor
            continua totalmente funcional sem IA.
          </p>
          <button className="btn primary" onClick={props.onOpenSettings}>
            Configurar IA
          </button>
        </div>
      ) : (
        <>
          <div className="ai-body">
            {ai.messages.length === 0 ? (
              <div className="note">
                Contexto: <strong>{props.module?.name ?? 'sem módulo'}</strong> · {provider?.label}{' '}
                / {settings.ai.model}
                <br />
                <br />
                Peça uma explicação, uma correcção ou uma optimização. O código do módulo activo é
                enviado como contexto apenas quando envia um pedido.
              </div>
            ) : null}
            {ai.messages.map((entry) => (
              <div
                key={entry.id}
                className={`ai-message ${entry.role} ${entry.error ? 'error' : ''}`}
              >
                <div className="meta">
                  {entry.role === 'user'
                    ? 'Você'
                    : `${provider?.label ?? 'IA'}${entry.streaming ? ' · a responder…' : ''}`}
                </div>
                {entry.content ? <RichText content={entry.content} /> : entry.streaming ? '…' : ''}
              </div>
            ))}
          </div>
          <div className="ai-actions">
            {[
              ['explicar', 'Explicar'],
              ['otimizar', 'Optimizar'],
              ['corrigir', 'Corrigir'],
              ['documentar', 'Documentar'],
              ['testes', 'Criar testes'],
              ['refactor', 'Refactorizar']
            ].map(([action, label]) => (
              <button
                key={action}
                className="chip"
                disabled={ai.sending || !context}
                onClick={() => void ai.send('', action)}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="ai-compose">
            <textarea
              value={input}
              onChange={(event) => setInput(event.target.value)}
              placeholder={
                context ? 'Pergunte sobre o código VBA…' : 'Abra um módulo para usar o assistente.'
              }
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.shiftKey) {
                  event.preventDefault()
                  void submit()
                }
              }}
            />
            <div className="row">
              <span className="quota">
                {settings.ai.model} · {quotaLeft.toLocaleString('pt-PT')} tokens restantes
              </span>
              {ai.sending ? (
                <button className="btn" onClick={() => void ai.stop()}>
                  <Square size={12} /> Parar
                </button>
              ) : (
                <button
                  className="btn primary"
                  onClick={() => void submit()}
                  disabled={!context || !input.trim()}
                >
                  <Send size={12} /> Enviar
                </button>
              )}
            </div>
            {ai.lastError ? (
              <span className="help" style={{ color: 'var(--danger)' }}>
                {ai.lastError}
              </span>
            ) : null}
          </div>
        </>
      )}
    </aside>
  )
}
