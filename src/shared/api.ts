/** Typed contract between the renderer and the Electron main process. */

import type { ModuleKind, VbaProject } from '../core/vba/model'

export interface OpenProjectResult {
  path: string
  fileName: string
  project: VbaProject
  /** True when the file contains no VBA project (e.g. .xlsx). */
  hasVba: boolean
  warnings: string[]
  readMs: number
}

export interface SaveModulePayload {
  /** Current module id (may change after a rename). */
  id: string
  name: string
  streamName: string
  kind: ModuleKind
  content: string
  attributes: string[]
  isNew?: boolean
  /** Previous name when the user renamed the module. */
  renamedFrom?: string
}

export interface DeletedModulePayload {
  id: string
  name: string
  streamName: string
  kind: ModuleKind
  sourceStreamPath?: string
}

export interface SaveProjectRequest {
  path?: string
  modules: SaveModulePayload[]
  /** Modules removed from the project; their streams and PROJECT entries are deleted. */
  deleted?: DeletedModulePayload[]
  /** RibbonX customUI.xml to add or replace in the OOXML package. */
  ribbon?: {
    xml: string
    /** Existing ZIP part path; new files default to customUI/customUI.xml. */
    path?: string
  }
  /** Save under a new path (dialog is shown in main). */
  saveAs?: boolean
}

export interface SaveProjectResult {
  path: string
  fileName: string
  bytes: number
  saveMs: number
  backupPath?: string
  warnings: string[]
  /** Project state re-read from the written file. */
  project: VbaProject
}

export interface ImportModulesResult {
  modules: Array<{
    fileName: string
    name: string
    kind: ModuleKind
    attributes: string[]
    content: string
    warnings: string[]
  }>
}

export interface ExportAddinResult {
  path: string
  size: number
}

export interface ExportModuleRequest {
  fileName: string
  text: string
  /** Título da caixa de guardar. Por omissão: “Exportar módulo”. */
  title?: string
  /** Nome do filtro de extensão. Por omissão: “Módulo VBA”. */
  filterName?: string
}

export type VbeMode = 'probe' | 'compile' | 'run'

export interface VbeStatus {
  available: boolean
  platform: string
  excelVersion?: string
  message: string
}

export interface VbeRunRequest {
  mode: 'compile' | 'run'
  /** Module.Macro, or just Macro for a unique project-level name. */
  macro?: string
}

export interface VbeRunResult {
  ok: boolean
  mode: 'compile' | 'run'
  code: string
  message: string
  components?: number
  durationMs: number
}

export type AiProviderId = 'openai' | 'gemini' | 'anthropic' | 'custom'

export interface AiProviderInfo {
  id: AiProviderId
  label: string
  defaultModel: string
  models: string[]
  /** True when the provider requires a base URL (self-hosted/proxy). */
  needsBaseUrl: boolean
  hasKey: boolean
}

export interface AiSettings {
  provider: AiProviderId
  model: string
  baseUrl: string
  temperature: number
  maxTokens: number
  monthlyQuotaTokens: number
  usedTokens: number
  cacheEnabled: boolean
  /** Mostrar sugestões inline enquanto se escreve (BYOK). */
  inlineSuggestions: boolean
}

export interface AiChatMessage {
  role: 'system' | 'user' | 'assistant'
  content: string
}

export interface AiChatRequest {
  requestId: string
  messages: AiChatMessage[]
  /** Extra context (module code) appended as a user message by the main process. */
  context?: string
  action?: string
}

export interface AiChunkEvent {
  requestId: string
  delta?: string
  done?: boolean
  error?: string
  usage?: { inputTokens: number; outputTokens: number; cached: boolean }
}

export interface AiInlineRequest {
  requestId: string
  prefix: string
  suffix: string
  moduleName: string
}

export interface AiInlineResult {
  text: string
  cached: boolean
}

export interface AppSettings {
  theme: 'dark' | 'light' | 'system'
  fontSize: number
  wordWrap: boolean
  minimap: boolean
  ai: AiSettings
  plan: 'free' | 'premium'
}

export interface SettingsUpdate {
  theme?: AppSettings['theme']
  fontSize?: number
  wordWrap?: boolean
  minimap?: boolean
  plan?: AppSettings['plan']
  ai?: Partial<AiSettings>
}

export interface SettingsSnapshot {
  settings: AppSettings
  keyStorage: 'os-encrypted' | 'plaintext-fallback'
  providers: AiProviderInfo[]
}

export interface ImportFileRequest {
  /** Restrict the dialog to module source files. */
  kind: 'modules'
}

export interface RecentProject {
  path: string
  fileName: string
  openedAt: number
}

export interface BackupInfo {
  path: string
  fileName: string
  createdAt: number
  size: number
}

export const IPC = {
  projectOpen: 'project:open',
  projectOpenPath: 'project:open-path',
  projectSave: 'project:save',
  projectClose: 'project:close',
  projectRecent: 'project:recent',
  projectBackups: 'project:backups',
  projectRestoreBackup: 'project:restore-backup',
  projectExportAddin: 'project:export-addin',
  projectOpenInExcel: 'project:open-in-excel',
  modulesImport: 'modules:import',
  moduleExport: 'modules:export',
  moduleExportAll: 'modules:export-all',
  vbeStatus: 'vbe:status',
  vbeRun: 'vbe:run',
  settingsGet: 'settings:get',
  settingsUpdate: 'settings:update',
  settingsSetKey: 'settings:set-key',
  settingsClearKey: 'settings:clear-key',
  aiChat: 'ai:chat',
  aiInline: 'ai:inline',
  aiCancel: 'ai:cancel',
  aiChunk: 'ai:chunk',
  aiClearCache: 'ai:clear-cache',
  appInfo: 'app:info',
  appCopyText: 'app:copy-text'
} as const
