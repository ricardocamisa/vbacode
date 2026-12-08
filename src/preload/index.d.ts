import {
  AiChatRequest,
  AiChunkEvent,
  AiInlineRequest,
  AiInlineResult,
  BackupInfo,
  ExportAddinResult,
  ExportModuleRequest,
  GitHubRepository,
  GitHubStatus,
  ImportModulesResult,
  InstalledExtension,
  InstallExtensionResult,
  InstallSkillResult,
  OpenProjectResult,
  RecentProject,
  SaveProjectRequest,
  SaveProjectResult,
  SettingsSnapshot,
  SettingsUpdate,
  SkillContent,
  SkillInfo,
  SourceControlStatus,
  VbeRunRequest,
  VbeRunResult,
  VbeStatus,
  WebExtensionImport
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
  web: {
    importFolder: () => Promise<WebExtensionImport | null>
    readFolder: (token: string) => Promise<WebExtensionImport>
    saveFile: (token: string, relativePath: string, content: string) => Promise<void>
  }
  extensions: {
    list: () => Promise<InstalledExtension[]>
    installFolder: () => Promise<InstallExtensionResult | null>
    setEnabled: (id: string, enabled: boolean) => Promise<void>
    remove: (id: string) => Promise<void>
  }
  skills: {
    list: () => Promise<SkillInfo[]>
    installFolder: () => Promise<InstallSkillResult | null>
    setEnabled: (id: string, enabled: boolean) => Promise<void>
    remove: (id: string) => Promise<void>
    context: () => Promise<string>
    read: (id: string) => Promise<SkillContent>
  }
  github: {
    status: () => Promise<GitHubStatus>
    setToken: (token: string) => Promise<GitHubStatus>
    clearToken: () => Promise<void>
    repositories: () => Promise<GitHubRepository[]>
    repoStatus: (path: string) => Promise<SourceControlStatus>
    commit: (path: string, message: string) => Promise<void>
    push: (path: string) => Promise<string>
    openUrl: (url: string) => Promise<void>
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
