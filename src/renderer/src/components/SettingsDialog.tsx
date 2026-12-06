import { useState } from 'react'
import { X } from 'lucide-react'
import type { AiProviderId, SettingsSnapshot, SettingsUpdate } from '../../../shared/api'

interface SettingsDialogProps {
  snapshot: SettingsSnapshot
  onClose: () => void
  onUpdate: (update: SettingsUpdate) => Promise<void>
  onSetKey: (provider: string, key: string) => Promise<void>
  onClearKey: (provider: string) => Promise<void>
  onClearCache: () => Promise<void>
}

export function SettingsDialog(props: SettingsDialogProps): React.JSX.Element {
  const { settings } = props.snapshot
  const [theme, setTheme] = useState(settings.theme)
  const [fontSize, setFontSize] = useState(settings.fontSize)
  const [wordWrap, setWordWrap] = useState(settings.wordWrap)
  const [minimap, setMinimap] = useState(settings.minimap)
  const [provider, setProvider] = useState<AiProviderId>(settings.ai.provider)
  const [model, setModel] = useState(settings.ai.model)
  const [baseUrl, setBaseUrl] = useState(settings.ai.baseUrl)
  const [temperature, setTemperature] = useState(settings.ai.temperature)
  const [maxTokens, setMaxTokens] = useState(settings.ai.maxTokens)
  const [quota, setQuota] = useState(settings.ai.monthlyQuotaTokens)
  const [cacheEnabled, setCacheEnabled] = useState(settings.ai.cacheEnabled)
  const [inlineSuggestions, setInlineSuggestions] = useState(settings.ai.inlineSuggestions)
  const [apiKey, setApiKey] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)

  const providerInfo = props.snapshot.providers.find((item) => item.id === provider)

  const save = async (): Promise<void> => {
    setBusy(true)
    try {
      await props.onUpdate({
        theme,
        fontSize,
        wordWrap,
        minimap,
        ai: {
          provider,
          model: model || providerInfo?.defaultModel || '',
          baseUrl,
          temperature,
          maxTokens,
          monthlyQuotaTokens: quota,
          cacheEnabled,
          inlineSuggestions
        }
      })
      setMessage('Preferências guardadas.')
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : 'Falha ao guardar preferências.')
    } finally {
      setBusy(false)
    }
  }

  const saveKey = async (): Promise<void> => {
    if (!apiKey.trim()) {
      setMessage('Introduza uma chave API antes de guardar.')
      return
    }
    setBusy(true)
    try {
      await props.onSetKey(provider, apiKey.trim())
      setApiKey('')
      setMessage('Chave guardada com segurança no sistema operativo.')
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : 'Falha ao guardar a chave.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="overlay" onClick={props.onClose}>
      <div className="dialog" onClick={(event) => event.stopPropagation()}>
        <div className="dialog-header">
          <h3>Preferências</h3>
          <button className="icon-btn" onClick={props.onClose}>
            <X size={15} />
          </button>
        </div>
        <div className="dialog-body">
          <fieldset>
            <legend>Interface</legend>
            <div className="field">
              <label>Tema</label>
              <div className="toggle-group">
                {(['dark', 'light', 'system'] as const).map((option) => (
                  <button
                    key={option}
                    className={theme === option ? 'active' : ''}
                    onClick={() => setTheme(option)}
                  >
                    {option === 'dark' ? 'Escuro' : option === 'light' ? 'Claro' : 'Sistema'}
                  </button>
                ))}
              </div>
            </div>
            <div className="row-2">
              <div className="field">
                <label>Tamanho da letra do editor ({fontSize}px)</label>
                <input
                  className="input"
                  type="number"
                  min={10}
                  max={24}
                  value={fontSize}
                  onChange={(event) => setFontSize(Number(event.target.value))}
                />
              </div>
              <div className="field">
                <label>Opções</label>
                <label className="checkbox">
                  <input
                    type="checkbox"
                    checked={wordWrap}
                    onChange={(event) => setWordWrap(event.target.checked)}
                  />
                  Quebra de linha
                </label>
                <label className="checkbox">
                  <input
                    type="checkbox"
                    checked={minimap}
                    onChange={(event) => setMinimap(event.target.checked)}
                  />
                  Minimapa
                </label>
              </div>
            </div>
          </fieldset>

          <fieldset>
            <legend>Inteligência Artificial (opcional)</legend>
            <div className="note">
              A IA é uma camada separada. O editor, a análise estática, a formatação e a
              importação/exportação funcionam sem rede e sem chave. As chaves são guardadas pelo
              processo principal com o cofre do sistema (
              {props.snapshot.keyStorage === 'os-encrypted'
                ? 'encriptação do SO disponível'
                : 'sem cofre do SO — fallback ofuscado'}
              ); nunca são expostas à interface.
            </div>
            <div className="row-2">
              <div className="field">
                <label>Fornecedor</label>
                <select
                  className="select"
                  value={provider}
                  onChange={(event) => {
                    const next = event.target.value as AiProviderId
                    setProvider(next)
                    const info = props.snapshot.providers.find((item) => item.id === next)
                    setModel(info?.defaultModel ?? '')
                  }}
                >
                  {props.snapshot.providers.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.label}
                      {item.hasKey ? ' ✓' : ''}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label>Modelo</label>
                <input
                  className="input"
                  value={model}
                  onChange={(event) => setModel(event.target.value)}
                  placeholder={providerInfo?.defaultModel}
                />
              </div>
            </div>
            {providerInfo?.needsBaseUrl ? (
              <div className="field">
                <label>URL base do proxy (compatível com OpenAI)</label>
                <input
                  className="input"
                  value={baseUrl}
                  onChange={(event) => setBaseUrl(event.target.value)}
                  placeholder="https://o-seu-backend.exemplo.com/v1"
                />
                <span className="help">
                  Aqui liga o seu backend seguro (por exemplo o proxy que implementar para o modelo
                  freemium).
                </span>
              </div>
            ) : (
              <div className="field">
                <label>URL base (opcional, para proxies compatíveis)</label>
                <input
                  className="input"
                  value={baseUrl}
                  onChange={(event) => setBaseUrl(event.target.value)}
                  placeholder="Deixe vazio para usar o endpoint oficial"
                />
              </div>
            )}
            <div className="row-2">
              <div className="field">
                <label>Temperatura ({temperature.toFixed(2)})</label>
                <input
                  className="input"
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={temperature}
                  onChange={(event) => setTemperature(Number(event.target.value))}
                />
              </div>
              <div className="field">
                <label>Máximo de tokens por resposta</label>
                <input
                  className="input"
                  type="number"
                  min={256}
                  max={8192}
                  value={maxTokens}
                  onChange={(event) => setMaxTokens(Number(event.target.value))}
                />
              </div>
            </div>
            <div className="row-2">
              <div className="field">
                <label>Quota mensal (tokens)</label>
                <input
                  className="input"
                  type="number"
                  min={10000}
                  max={5000000}
                  step={10000}
                  value={quota}
                  onChange={(event) => setQuota(Number(event.target.value))}
                />
                <span className="help">
                  Utilizados este mês: {settings.ai.usedTokens.toLocaleString('pt-PT')} de{' '}
                  {settings.ai.monthlyQuotaTokens.toLocaleString('pt-PT')}
                </span>
              </div>
              <div className="field">
                <label>Cache</label>
                <label className="checkbox">
                  <input
                    type="checkbox"
                    checked={cacheEnabled}
                    onChange={(event) => setCacheEnabled(event.target.checked)}
                  />
                  Reutilizar respostas idênticas (24 h)
                </label>
                <label className="checkbox">
                  <input
                    type="checkbox"
                    checked={inlineSuggestions}
                    onChange={(event) => setInlineSuggestions(event.target.checked)}
                  />
                  Sugestões inline ao escrever (Tab para aceitar)
                </label>
                <button
                  className="btn"
                  onClick={() => {
                    void props
                      .onClearCache()
                      .then(() => setMessage('Cache de IA limpa.'))
                      .catch(() => setMessage('Falha ao limpar a cache.'))
                  }}
                >
                  Limpar cache
                </button>
              </div>
            </div>
            <div className="field">
              <label>Chave API ({providerInfo?.label ?? provider})</label>
              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  className="input"
                  type="password"
                  value={apiKey}
                  onChange={(event) => setApiKey(event.target.value)}
                  placeholder={
                    providerInfo?.hasKey
                      ? 'Chave configurada — introduza outra para substituir'
                      : 'Introduza a chave API'
                  }
                  style={{ flex: 1 }}
                />
                <button className="btn" onClick={() => void saveKey()} disabled={busy}>
                  Guardar chave
                </button>
                {providerInfo?.hasKey ? (
                  <button className="btn danger" onClick={() => void props.onClearKey(provider)}>
                    Remover
                  </button>
                ) : null}
              </div>
              <span className="help">
                A chave é enviada apenas para o processo principal e usada nas chamadas ao
                fornecedor. Nunca é escrita em logs nem no localStorage do renderer.
              </span>
            </div>
            <div className="note">
              Plano actual: <strong>{settings.plan === 'premium' ? 'Premium' : 'Gratuito'}</strong>.
              O núcleo é gratuito e completo. O modelo freemium com cobrança gerida por servidor
              será ligado na v2; até lá a IA usa a sua própria chave (BYOK) ou um endpoint proxy
              configurado por si. Não há limites artificiais no editor.
            </div>
          </fieldset>

          {message ? (
            <div className="note" style={{ color: 'var(--primary)' }}>
              {message}
            </div>
          ) : null}
        </div>
        <div className="dialog-footer">
          <button className="btn ghost" onClick={props.onClose}>
            Fechar
          </button>
          <button className="btn primary" onClick={() => void save()} disabled={busy}>
            Guardar preferências
          </button>
        </div>
      </div>
    </div>
  )
}
