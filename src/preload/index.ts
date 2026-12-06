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
  type ImportModulesResult,
  type OpenProjectResult,
  type RecentProject,
  type SaveProjectRequest,
  type SaveProjectResult,
  type SettingsSnapshot,
  type SettingsUpdate,
  type VbeRunRequest,
  type VbeRunResult,
  type VbeStatus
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
