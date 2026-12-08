/** Persistent application settings plus OS-encrypted AI keys. */

import { app, safeStorage } from 'electron'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, normalize } from 'node:path'
import type {
  AiProviderId,
  AiSettings,
  AppSettings,
  RecentProject,
  SettingsSnapshot,
  SettingsUpdate
} from '../../shared/api'

interface StoredSettings extends AppSettings {
  quotaMonth: string
  recent: RecentProject[]
}

const DEFAULTS: StoredSettings = {
  theme: 'dark',
  language: 'en',
  fontSize: 14,
  wordWrap: false,
  minimap: true,
  plan: 'free',
  features: {
    webSurface: false,
    github: false,
    skills: true
  },
  ai: {
    provider: 'openai',
    model: 'gpt-4o-mini',
    baseUrl: '',
    temperature: 0.3,
    maxTokens: 2048,
    monthlyQuotaTokens: 200000,
    usedTokens: 0,
    cacheEnabled: true,
    inlineSuggestions: true
  },
  quotaMonth: currentMonth(),
  recent: []
}

const PROVIDER_META: Record<
  AiProviderId,
  { label: string; defaultModel: string; models: string[]; needsBaseUrl: boolean }
> = {
  openai: {
    label: 'OpenAI',
    defaultModel: 'gpt-4o-mini',
    models: ['gpt-4o-mini', 'gpt-4o', 'gpt-4.1-mini'],
    needsBaseUrl: false
  },
  gemini: {
    label: 'Google Gemini',
    defaultModel: 'gemini-2.0-flash',
    models: ['gemini-2.0-flash', 'gemini-1.5-pro'],
    needsBaseUrl: false
  },
  anthropic: {
    label: 'Anthropic Claude',
    defaultModel: 'claude-sonnet-4-20250514',
    models: ['claude-sonnet-4-20250514', 'claude-haiku-4-5-20251001'],
    needsBaseUrl: false
  },
  custom: {
    label: 'Endpoint compatível (proxy próprio)',
    defaultModel: 'gpt-4o-mini',
    models: [],
    needsBaseUrl: true
  }
}

function currentMonth(): string {
  const date = new Date()
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`
}

function dataDir(): string {
  const dir = app.getPath('userData')
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true })
  return dir
}

function settingsPath(): string {
  return join(dataDir(), 'settings.json')
}

function keysPath(): string {
  return join(dataDir(), 'ai-keys.json')
}

function readJson<T>(path: string, fallback: T): T {
  try {
    if (!existsSync(path)) return fallback
    return { ...fallback, ...(JSON.parse(readFileSync(path, 'utf8')) as T) }
  } catch {
    return fallback
  }
}

export function loadSettings(): StoredSettings {
  const loaded = readJson<StoredSettings>(settingsPath(), DEFAULTS)
  loaded.ai = { ...DEFAULTS.ai, ...loaded.ai }
  loaded.features = { ...DEFAULTS.features, ...loaded.features }
  if (loaded.language !== 'en' && loaded.language !== 'pt') loaded.language = 'en'
  if (loaded.quotaMonth !== currentMonth()) {
    loaded.quotaMonth = currentMonth()
    loaded.ai.usedTokens = 0
  }
  return loaded
}

export function saveSettings(settings: StoredSettings): void {
  writeFileSync(settingsPath(), JSON.stringify(settings, null, 2), 'utf8')
}

export function updateSettings(update: SettingsUpdate): StoredSettings {
  const settings = loadSettings()
  if (update.theme !== undefined) {
    if (update.theme !== 'dark' && update.theme !== 'light') throw new Error('Tema inválido.')
    settings.theme = update.theme
  }
  if (typeof update.fontSize === 'number')
    settings.fontSize = Math.min(24, Math.max(10, update.fontSize))
  if (typeof update.wordWrap === 'boolean') settings.wordWrap = update.wordWrap
  if (typeof update.minimap === 'boolean') settings.minimap = update.minimap
  if (update.language !== undefined) {
    if (update.language !== 'en' && update.language !== 'pt') throw new Error('Idioma inválido.')
    settings.language = update.language
  }
  if (update.features !== undefined) {
    if (!update.features || typeof update.features !== 'object') {
      throw new Error('Funcionalidades inválidas.')
    }
    for (const key of ['webSurface', 'github', 'skills'] as const) {
      const value = update.features[key]
      if (value !== undefined && typeof value !== 'boolean') {
        throw new Error('Funcionalidade inválida.')
      }
      if (typeof value === 'boolean') settings.features[key] = value
    }
  }
  if (update.plan !== undefined) {
    if (update.plan !== 'free' && update.plan !== 'premium') throw new Error('Plano inválido.')
    settings.plan = update.plan
  }
  if (update.ai !== undefined) {
    if (!update.ai || typeof update.ai !== 'object' || Array.isArray(update.ai)) {
      throw new Error('Configuração de IA inválida.')
    }
    const next = update.ai
    if (
      next.provider !== undefined &&
      !['openai', 'gemini', 'anthropic', 'custom'].includes(next.provider)
    ) {
      throw new Error('Fornecedor de IA inválido.')
    }
    if (next.model !== undefined && (typeof next.model !== 'string' || next.model.length > 128)) {
      throw new Error('Modelo inválido.')
    }
    if (next.baseUrl !== undefined) {
      if (typeof next.baseUrl !== 'string' || next.baseUrl.length > 2048) {
        throw new Error('URL base inválida.')
      }
    }
    if (next.temperature !== undefined) {
      if (typeof next.temperature !== 'number' || !Number.isFinite(next.temperature)) {
        throw new Error('Temperatura inválida.')
      }
      next.temperature = Math.min(1, Math.max(0, next.temperature))
    }
    if (next.maxTokens !== undefined) {
      if (!Number.isInteger(next.maxTokens) || next.maxTokens < 16 || next.maxTokens > 8192) {
        throw new Error('Máximo de tokens inválido (16–8192).')
      }
    }
    if (next.monthlyQuotaTokens !== undefined) {
      if (
        !Number.isInteger(next.monthlyQuotaTokens) ||
        next.monthlyQuotaTokens < 1000 ||
        next.monthlyQuotaTokens > 10000000
      ) {
        throw new Error('Quota mensal inválida (1000–10 000 000).')
      }
    }
    if (next.cacheEnabled !== undefined && typeof next.cacheEnabled !== 'boolean') {
      throw new Error('Cache inválido.')
    }
    if (next.inlineSuggestions !== undefined && typeof next.inlineSuggestions !== 'boolean') {
      throw new Error('Sugestões inline inválidas.')
    }
    settings.ai = { ...settings.ai, ...next }
    const meta = PROVIDER_META[settings.ai.provider]
    if (meta && update.ai.provider) {
      settings.ai.model = settings.ai.model || meta.defaultModel
    }
  }
  saveSettings(settings)
  return settings
}

function recentKey(path: string): string {
  return normalize(path).toLowerCase()
}

export function recentProjects(): RecentProject[] {
  const seen = new Set<string>()
  return loadSettings()
    .recent.filter((item) => {
      const key = recentKey(item.path)
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
    .slice(0, 8)
}

export function touchRecent(path: string, fileName: string): void {
  const settings = loadSettings()
  const key = recentKey(path)
  settings.recent = [
    { path, fileName, openedAt: Date.now() },
    ...settings.recent.filter((item) => recentKey(item.path) !== key)
  ].slice(0, 8)
  saveSettings(settings)
}

export function removeRecent(path: string): void {
  const settings = loadSettings()
  const key = recentKey(path)
  settings.recent = settings.recent.filter((item) => recentKey(item.path) !== key)
  saveSettings(settings)
}

export function consumeTokens(tokens: number): void {
  if (tokens <= 0) return
  const settings = loadSettings()
  settings.ai.usedTokens += Math.round(tokens)
  saveSettings(settings)
}

export function quotaExceeded(): boolean {
  const settings = loadSettings()
  return settings.ai.usedTokens >= settings.ai.monthlyQuotaTokens
}

export function quotaRemaining(): number {
  const settings = loadSettings()
  return Math.max(0, settings.ai.monthlyQuotaTokens - settings.ai.usedTokens)
}

function readKeys(): Record<string, string> {
  try {
    if (!existsSync(keysPath())) return {}
    return JSON.parse(readFileSync(keysPath(), 'utf8')) as Record<string, string>
  } catch {
    return {}
  }
}

export function setApiKey(provider: AiProviderId, key: string): void {
  const keys = readKeys()
  if (!key) {
    delete keys[provider]
  } else if (safeStorage.isEncryptionAvailable()) {
    keys[provider] = `enc:${safeStorage.encryptString(key).toString('base64')}`
  } else {
    // Last resort on systems without a keyring service: obfuscated, never plain.
    keys[provider] = `raw:${Buffer.from(key, 'utf8').toString('base64')}`
  }
  writeFileSync(keysPath(), JSON.stringify(keys, null, 2), { encoding: 'utf8', mode: 0o600 })
}

export function getApiKey(provider: AiProviderId): string | null {
  const stored = readKeys()[provider]
  if (!stored) return null
  try {
    if (stored.startsWith('enc:')) {
      if (!safeStorage.isEncryptionAvailable()) return null
      return safeStorage.decryptString(Buffer.from(stored.slice(4), 'base64'))
    }
    if (stored.startsWith('raw:')) {
      return Buffer.from(stored.slice(4), 'base64').toString('utf8')
    }
    return null
  } catch {
    return null
  }
}

export function hasApiKey(provider: AiProviderId): boolean {
  return getApiKey(provider) !== null
}

export function keyStorageMode(): SettingsSnapshot['keyStorage'] {
  return safeStorage.isEncryptionAvailable() ? 'os-encrypted' : 'plaintext-fallback'
}

export function snapshot(): SettingsSnapshot {
  const settings = loadSettings()
  const providers = (Object.keys(PROVIDER_META) as AiProviderId[]).map((id) => ({
    id,
    ...PROVIDER_META[id],
    hasKey: hasApiKey(id)
  }))
  return {
    settings: {
      theme: settings.theme,
      language: settings.language,
      fontSize: settings.fontSize,
      wordWrap: settings.wordWrap,
      minimap: settings.minimap,
      plan: settings.plan,
      features: settings.features,
      ai: settings.ai
    },
    keyStorage: keyStorageMode(),
    providers
  }
}

export function providerMeta(id: AiProviderId): (typeof PROVIDER_META)[AiProviderId] {
  return PROVIDER_META[id]
}

export function usedTokens(): number {
  return loadSettings().ai.usedTokens
}

export function quotaMonth(): string {
  return loadSettings().quotaMonth
}

export function setUsedTokens(value: number): void {
  const settings = loadSettings()
  settings.ai.usedTokens = value
  saveSettings(settings)
}

export function aiSettings(): AiSettings {
  return loadSettings().ai
}
