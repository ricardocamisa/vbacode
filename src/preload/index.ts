import { contextBridge, ipcRenderer } from 'electron'
import {
  IPC,
  type AiChatRequest,
  type AiChunkEvent,
  type AiInlineRequest,
  type AiInlineResult,
  type BackupInfo,
  type ExportModuleRequest,
  type ExportAddinResult,
  type GitHubRepository,
  type GitHubStatus,
  type ImportModulesResult,
  type InstalledExtension,
  type InstallExtensionResult,
  type InstallSkillResult,
  type OpenProjectResult,
  type RecentProject,
  type SaveProjectRequest,
  type SaveProjectResult,
  type SettingsSnapshot,
  type SettingsUpdate,
  type SkillContent,
  type SkillInfo,
  type SourceControlStatus,
  type VbeRunRequest,
  type VbeRunResult,
  type VbeStatus,
  type WebExtensionImport
} from '../shared/api'

const api = {
  window: {
    minimize: (): Promise<void> => ipcRenderer.invoke('window:minimize'),
    toggleMaximize: (): Promise<boolean> => ipcRenderer.invoke('window:toggle-maximize'),
    close: (): Promise<void> => ipcRenderer.invoke('window:close'),
    isMaximized: (): Promise<boolean> => ipcRenderer.invoke('window:is-maximized'),
    setOverlayTheme: (mode: 'dark' | 'light'): void =>
      ipcRenderer.send('window:set-overlay-theme', mode),
    subscribeWindowState: (callback: (isMaximized: boolean) => void): (() => void) => {
      const listener = (_event: unknown, state: boolean): void => callback(state)
      ipcRenderer.on('window:maximized-changed', listener)
      ipcRenderer.send('window:subscribe-state')
      return () => ipcRenderer.removeListener('window:maximized-changed', listener)
    }
  },
  project: {
    open: (): Promise<OpenProjectResult | null> => ipcRenderer.invoke(IPC.projectOpen),
    openPath: (path: string): Promise<OpenProjectResult> =>
      ipcRenderer.invoke(IPC.projectOpenPath, path),
    save: (request: SaveProjectRequest): Promise<SaveProjectResult> =>
      ipcRenderer.invoke(IPC.projectSave, request),
    close: (): Promise<void> => ipcRenderer.invoke(IPC.projectClose),
    recent: (): Promise<RecentProject[]> => ipcRenderer.invoke(IPC.projectRecent),
    backups: (): Promise<BackupInfo[]> => ipcRenderer.invoke(IPC.projectBackups),
    restoreBackup: (path: string): Promise<OpenProjectResult> =>
      ipcRenderer.invoke(IPC.projectRestoreBackup, path),
    exportAddin: (): Promise<ExportAddinResult | null> =>
      ipcRenderer.invoke(IPC.projectExportAddin),
    openInExcel: (): Promise<void> => ipcRenderer.invoke(IPC.projectOpenInExcel)
  },
  modules: {
    import: (): Promise<ImportModulesResult> => ipcRenderer.invoke(IPC.modulesImport),
    export: (request: ExportModuleRequest): Promise<string | null> =>
      ipcRenderer.invoke(IPC.moduleExport, request),
    exportAll: (
      modules: Array<{ name: string; kind: string; content: string; attributes: string[] }>
    ): Promise<{ directory: string; count: number } | null> =>
      ipcRenderer.invoke(IPC.moduleExportAll, modules)
  },
  vbe: {
    status: (): Promise<VbeStatus> => ipcRenderer.invoke(IPC.vbeStatus),
    run: (request: VbeRunRequest): Promise<VbeRunResult> => ipcRenderer.invoke(IPC.vbeRun, request)
  },
  settings: {
    get: (): Promise<SettingsSnapshot> => ipcRenderer.invoke(IPC.settingsGet),
    update: (update: SettingsUpdate): Promise<SettingsSnapshot> =>
      ipcRenderer.invoke(IPC.settingsUpdate, update),
    setKey: (provider: string, key: string): Promise<SettingsSnapshot> =>
      ipcRenderer.invoke(IPC.settingsSetKey, provider, key),
    clearKey: (provider: string): Promise<SettingsSnapshot> =>
      ipcRenderer.invoke(IPC.settingsClearKey, provider)
  },
  ai: {
    chat: (request: AiChatRequest): Promise<{ accepted: boolean }> =>
      ipcRenderer.invoke(IPC.aiChat, request),
    inline: (request: AiInlineRequest): Promise<AiInlineResult> =>
      ipcRenderer.invoke(IPC.aiInline, request),
    cancel: (requestId: string): Promise<boolean> => ipcRenderer.invoke(IPC.aiCancel, requestId),
    clearCache: (): Promise<number> => ipcRenderer.invoke(IPC.aiClearCache),
    onChunk: (callback: (event: AiChunkEvent) => void): (() => void) => {
      const listener = (_event: unknown, payload: AiChunkEvent): void => callback(payload)
      ipcRenderer.on(IPC.aiChunk, listener)
      return () => ipcRenderer.removeListener(IPC.aiChunk, listener)
    }
  },
  web: {
    importFolder: (): Promise<WebExtensionImport | null> => ipcRenderer.invoke(IPC.webImportFolder),
    readFolder: (token: string): Promise<WebExtensionImport> =>
      ipcRenderer.invoke(IPC.webReadFolder, token),
    saveFile: (token: string, relativePath: string, content: string): Promise<void> =>
      ipcRenderer.invoke(IPC.webSaveFile, token, relativePath, content)
  },
  extensions: {
    list: (): Promise<InstalledExtension[]> => ipcRenderer.invoke(IPC.extensionsList),
    installFolder: (): Promise<InstallExtensionResult | null> =>
      ipcRenderer.invoke(IPC.extensionsInstallFolder),
    setEnabled: (id: string, enabled: boolean): Promise<void> =>
      ipcRenderer.invoke(IPC.extensionsSetEnabled, id, enabled),
    remove: (id: string): Promise<void> => ipcRenderer.invoke(IPC.extensionsRemove, id)
  },
  skills: {
    list: (): Promise<SkillInfo[]> => ipcRenderer.invoke(IPC.skillsList),
    installFolder: (): Promise<InstallSkillResult | null> =>
      ipcRenderer.invoke(IPC.skillsInstallFolder),
    setEnabled: (id: string, enabled: boolean): Promise<void> =>
      ipcRenderer.invoke(IPC.skillsSetEnabled, id, enabled),
    remove: (id: string): Promise<void> => ipcRenderer.invoke(IPC.skillsRemove, id),
    context: (): Promise<string> => ipcRenderer.invoke(IPC.skillsContext),
    read: (id: string): Promise<SkillContent> => ipcRenderer.invoke(IPC.skillsRead, id)
  },
  github: {
    status: (): Promise<GitHubStatus> => ipcRenderer.invoke(IPC.githubStatus),
    setToken: (token: string): Promise<GitHubStatus> =>
      ipcRenderer.invoke(IPC.githubSetToken, token),
    clearToken: (): Promise<void> => ipcRenderer.invoke(IPC.githubClearToken),
    repositories: (): Promise<GitHubRepository[]> => ipcRenderer.invoke(IPC.githubRepositories),
    repoStatus: (path: string): Promise<SourceControlStatus> =>
      ipcRenderer.invoke(IPC.githubRepoStatus, path),
    commit: (path: string, message: string): Promise<void> =>
      ipcRenderer.invoke(IPC.githubCommit, path, message),
    push: (path: string): Promise<string> => ipcRenderer.invoke(IPC.githubPush, path),
    openUrl: (url: string): Promise<void> => ipcRenderer.invoke(IPC.githubOpenUrl, url)
  },
  app: {
    info: (): Promise<{
      version: string
      electron: string
      chrome: string
      node: string
      platform: string
      project: { path: string; modules: number } | null
    }> => ipcRenderer.invoke(IPC.appInfo),
    copyText: (text: string): Promise<void> => ipcRenderer.invoke(IPC.appCopyText, text)
  },
  platform: process.platform
}

if (process.contextIsolated) {
  try {
    contextBridge.exposeInMainWorld('api', api)
  } catch (error) {
    console.error(error)
  }
} else {
  const globalWindow = window as unknown as { api: typeof api }
  globalWindow.api = api
}
