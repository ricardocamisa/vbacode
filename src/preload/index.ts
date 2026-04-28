import { contextBridge, ipcRenderer } from 'electron'
import { electronAPI } from '@electron-toolkit/preload'

// Custom APIs for renderer
const api = {
  window: {
    minimize: () => ipcRenderer.invoke('window:minimize'),
    toggleMaximize: () => ipcRenderer.invoke('window:toggle-maximize'),
    close: () => ipcRenderer.invoke('window:close'),
    isMaximized: () => ipcRenderer.invoke('window:is-maximized') as Promise<boolean>,
    setOverlayTheme: (mode: 'dark' | 'light') => ipcRenderer.send('window:set-overlay-theme', mode),
    subscribeWindowState: (callback: (isMaximized: boolean) => void) => {
      const listener = (_event: unknown, state: boolean): void => callback(state)
      ipcRenderer.on('window:maximized-changed', listener)
      ipcRenderer.send('window:subscribe-state')
      return () => ipcRenderer.removeListener('window:maximized-changed', listener)
    }
  },
  fs: {
    readFile: (path: string) => ipcRenderer.invoke('fs:read-file', path),
    writeFile: (path: string, buffer: Uint8Array) =>
      ipcRenderer.invoke('fs:write-file', path, buffer),
    openDialog: () =>
      ipcRenderer.invoke('fs:open-dialog') as Promise<{ filePath: string; buffer: number[] } | null>
  },
  platform: process.platform
}

// Use `contextBridge` APIs to expose Electron APIs to
// renderer only if context isolation is enabled, otherwise
// just add to the DOM global.
if (process.contextIsolated) {
  try {
    contextBridge.exposeInMainWorld('electron', electronAPI)
    contextBridge.exposeInMainWorld('api', api)
  } catch (error) {
    console.error(error)
  }
} else {
  // @ts-ignore (define in dts)
  window.electron = electronAPI
  // @ts-ignore (define in dts)
  window.api = api
}
