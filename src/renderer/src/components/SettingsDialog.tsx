import { useState } from 'react'
import { X } from 'lucide-react'
import type {
  AiProviderId,
  AppLanguage,
  FeatureSettings,
  SettingsSnapshot,
  SettingsUpdate
} from '../../../shared/api'
import { useI18n } from '../i18n'

interface SettingsDialogProps {
  snapshot: SettingsSnapshot
  onClose: () => void
  onUpdate: (update: SettingsUpdate) => Promise<void>
  onSetKey: (provider: string, key: string) => Promise<void>
  onClearKey: (provider: string) => Promise<void>
  onClearCache: () => Promise<void>
}

export function SettingsDialog(props: SettingsDialogProps): React.JSX.Element {
  const { t } = useI18n()
  const { settings } = props.snapshot
  const [theme, setTheme] = useState(settings.theme)
  const [language, setLanguage] = useState<AppLanguage>(settings.language)
  const [features, setFeatures] = useState<FeatureSettings>(settings.features)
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
        language,
        features,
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
      setMessage(t('settings.saved'))
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : t('settings.saveFailed'))
    } finally {
      setBusy(false)
    }
  }

  const saveKey = async (): Promise<void> => {
    if (!apiKey.trim()) {
      setMessage(t('settings.keyNeed'))
      return
    }
    setBusy(true)
    try {
      await props.onSetKey(provider, apiKey.trim())
      setApiKey('')
      setMessage(t('settings.keySaved'))
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : t('settings.keyFailed'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="overlay" onClick={props.onClose}>
      <div className="dialog" onClick={(event) => event.stopPropagation()}>
        <div className="dialog-header">
          <h3>{t('settings.title')}</h3>
          <button className="icon-btn" onClick={props.onClose}>
            <X size={15} />
          </button>
        </div>
        <div className="dialog-body">
          <fieldset>
            <legend>{t('settings.interface')}</legend>
            <div className="row-2">
              <div className="field">
                <label>{t('settings.theme')}</label>
                <div className="toggle-group">
                  {(['dark', 'light', 'system'] as const).map((option) => (
                    <button
                      key={option}
                      className={theme === option ? 'active' : ''}
                      onClick={() => setTheme(option)}
                    >
                      {option === 'dark'
                        ? t('settings.themeDark')
                        : option === 'light'
                          ? t('settings.themeLight')
                          : t('settings.themeSystem')}
                    </button>
                  ))}
                </div>
              </div>
              <div className="field">
                <label>{t('settings.language')}</label>
                <div className="toggle-group">
                  <button
                    className={language === 'en' ? 'active' : ''}
                    onClick={() => setLanguage('en')}
                  >
                    {t('settings.english')}
                  </button>
                  <button
                    className={language === 'pt' ? 'active' : ''}
                    onClick={() => setLanguage('pt')}
                  >
                    {t('settings.portuguese')}
                  </button>
                </div>
                <span className="help">{t('settings.languageHint')}</span>
              </div>
            </div>
            <div className="row-2">
              <div className="field">
                <label>{t('settings.editorFontSize', { size: fontSize })}</label>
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
                <label>{t('settings.options')}</label>
                <label className="checkbox">
                  <input
                    type="checkbox"
                    checked={wordWrap}
                    onChange={(event) => setWordWrap(event.target.checked)}
                  />
                  {t('settings.wordWrap')}
                </label>
                <label className="checkbox">
                  <input
                    type="checkbox"
                    checked={minimap}
                    onChange={(event) => setMinimap(event.target.checked)}
                  />
                  {t('settings.minimap')}
                </label>
              </div>
            </div>
          </fieldset>

          <fieldset>
            <legend>{t('settings.features')}</legend>
            <div className="note">{t('settings.featuresHint')}</div>
            <label className="checkbox">
              <input
                type="checkbox"
                checked={features.webSurface}
                onChange={(event) =>
                  setFeatures((current) => ({ ...current, webSurface: event.target.checked }))
                }
              />
              {t('settings.webSurface')} — {t('settings.webSurfaceHint')}
            </label>
            <label className="checkbox">
              <input
                type="checkbox"
                checked={features.github}
                onChange={(event) =>
                  setFeatures((current) => ({ ...current, github: event.target.checked }))
                }
              />
              {t('settings.github')} — {t('settings.githubHint')}
            </label>
            <label className="checkbox">
              <input
                type="checkbox"
                checked={features.skills}
                onChange={(event) =>
                  setFeatures((current) => ({ ...current, skills: event.target.checked }))
                }
              />
              {t('extensions.skills')} — {t('skills.enabledContext')}
            </label>
          </fieldset>

          <fieldset>
            <legend>{t('settings.aiOptional')}</legend>
            <div className="note">
              {t('settings.aiNote', {
                storage:
                  props.snapshot.keyStorage === 'os-encrypted'
                    ? t('settings.storageEncrypted')
                    : t('settings.storageFallback')
              })}
            </div>
            <div className="row-2">
              <div className="field">
                <label>{t('settings.provider')}</label>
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
                <label>{t('settings.model')}</label>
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
                <label>{t('settings.baseUrlProxy')}</label>
                <input
                  className="input"
                  value={baseUrl}
                  onChange={(event) => setBaseUrl(event.target.value)}
                  placeholder="https://your-backend.example.com/v1"
                />
                <span className="help">{t('settings.baseUrlProxyHint')}</span>
              </div>
            ) : (
              <div className="field">
                <label>{t('settings.baseUrlOptional')}</label>
                <input
                  className="input"
                  value={baseUrl}
                  onChange={(event) => setBaseUrl(event.target.value)}
                  placeholder={t('settings.baseUrlPlaceholder')}
                />
              </div>
            )}
            <div className="row-2">
              <div className="field">
                <label>
                  {t('settings.temperature')} ({temperature.toFixed(2)})
                </label>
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
                <label>{t('settings.maxTokensResponse')}</label>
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
                <label>{t('settings.monthlyQuota')}</label>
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
                  {t('settings.quotaUsed', {
                    used: settings.ai.usedTokens.toLocaleString(
                      language === 'pt' ? 'pt-PT' : 'en-US'
                    ),
                    total: settings.ai.monthlyQuotaTokens.toLocaleString(
                      language === 'pt' ? 'pt-PT' : 'en-US'
                    )
                  })}
                </span>
              </div>
              <div className="field">
                <label>{t('settings.cache')}</label>
                <label className="checkbox">
                  <input
                    type="checkbox"
                    checked={cacheEnabled}
                    onChange={(event) => setCacheEnabled(event.target.checked)}
                  />
                  {t('settings.cacheHint')}
                </label>
                <label className="checkbox">
                  <input
                    type="checkbox"
                    checked={inlineSuggestions}
                    onChange={(event) => setInlineSuggestions(event.target.checked)}
                  />
                  {t('settings.inlineHint')}
                </label>
                <button
                  className="btn"
                  onClick={() => {
                    void props
                      .onClearCache()
                      .then(() => setMessage(t('settings.clearCacheDone')))
                      .catch(() => setMessage(t('settings.clearCacheFailed')))
                  }}
                >
                  {t('settings.clearCache')}
                </button>
              </div>
            </div>
            <div className="field">
              <label>
                {t('settings.apiKey')} ({providerInfo?.label ?? provider})
              </label>
              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  className="input"
                  type="password"
                  value={apiKey}
                  onChange={(event) => setApiKey(event.target.value)}
                  placeholder={
                    providerInfo?.hasKey
                      ? t('settings.apiKeyPlaceholderSet')
                      : t('settings.apiKeyPlaceholderEmpty')
                  }
                  style={{ flex: 1 }}
                />
                <button className="btn" onClick={() => void saveKey()} disabled={busy}>
                  {t('settings.saveKey')}
                </button>
                {providerInfo?.hasKey ? (
                  <button className="btn danger" onClick={() => void props.onClearKey(provider)}>
                    {t('common.remove')}
                  </button>
                ) : null}
              </div>
              <span className="help">{t('settings.keySecurity')}</span>
            </div>
            <div className="note">
              {t('settings.planNote', {
                plan: settings.plan === 'premium' ? t('settings.premium') : t('settings.free')
              })}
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
            {t('settings.close')}
          </button>
          <button className="btn primary" onClick={() => void save()} disabled={busy}>
            {t('settings.savePreferences')}
          </button>
        </div>
      </div>
    </div>
  )
}
