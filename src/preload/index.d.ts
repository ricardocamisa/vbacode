import {
  AiChatRequest,
  AiChunkEvent,
  AiInlineRequest,
  AiInlineResult,
  BackupInfo,
  ExportAddinResult,
  ExportModuleRequest,
  ImportModulesResult,
  OpenProjectResult,
  RecentProject,
  SaveProjectRequest,
  SaveProjectResult,
  SettingsSnapshot,
  SettingsUpdate,
  VbeRunRequest,
  VbeRunResult,
  VbeStatus
} from '../shared/api'

interface WindowControlsApi {
  minimize: () => Promise<void>
  toggleMaximize: () => Promise<boolean>
  close: () => Promise<void>
  isMaximized: () => Promise<boolean>
  setOverlayTheme: (mode: 'dark' | 'light') => void
  subscribeWindowState: (callback: (isMaximized: boolean) => void) => () => void
}

interface RendererApi {
  window: WindowControlsApi
  project: {
    open: () => Promise<OpenProjectResult | null>
    openPath: (path: string) => Promise<OpenProjectResult>
    save: (request: SaveProjectRequest) => Promise<SaveProjectResult>
    close: () => Promise<void>
    recent: () => Promise<RecentProject[]>
    backups: () => Promise<BackupInfo[]>
    restoreBackup: (path: string) => Promise<OpenProjectResult>
    exportAddin: () => Promise<ExportAddinResult | null>
    openInExcel: () => Promise<void>
  }
  modules: {
    import: () => Promise<ImportModulesResult>
    export: (request: ExportModuleRequest) => Promise<string | null>
    exportAll: (
      modules: Array<{ name: string; kind: string; content: string; attributes: string[] }>
    ) => Promise<{ directory: string; count: number } | null>
  }
  vbe: {
    status: () => Promise<VbeStatus>
    run: (request: VbeRunRequest) => Promise<VbeRunResult>
  }
  settings: {
    get: () => Promise<SettingsSnapshot>
    update: (update: SettingsUpdate) => Promise<SettingsSnapshot>
    setKey: (provider: string, key: string) => Promise<SettingsSnapshot>
    clearKey: (provider: string) => Promise<SettingsSnapshot>
  }
  ai: {
    chat: (request: AiChatRequest) => Promise<{ accepted: boolean }>
    inline: (request: AiInlineRequest) => Promise<AiInlineResult>
    cancel: (requestId: string) => Promise<boolean>
    clearCache: () => Promise<number>
    onChunk: (callback: (event: AiChunkEvent) => void) => () => void
  }
  app: {
    info: () => Promise<{
      version: string
      electron: string
      chrome: string
      node: string
      platform: string
      project: { path: string; modules: number } | null
    }>
    copyText: (text: string) => Promise<void>
  }
  platform: string
}

declare global {
  interface Window {
    api: RendererApi
  }
}
