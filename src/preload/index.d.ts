import { ElectronAPI } from '@electron-toolkit/preload'

interface WindowControlsApi {
  minimize: () => Promise<void>
  toggleMaximize: () => Promise<boolean>
  close: () => Promise<void>
  isMaximized: () => Promise<boolean>
  setOverlayTheme: (mode: 'dark' | 'light') => void
  subscribeWindowState: (callback: (isMaximized: boolean) => void) => () => void
}

interface OpenDialogResult {
  filePath: string
  buffer: number[]
}

interface FsApi {
  readFile: (path: string) => Promise<Uint8Array>
  writeFile: (path: string, buffer: Uint8Array) => Promise<void>
  openDialog: () => Promise<OpenDialogResult | null>
}

interface RendererApi {
  window: WindowControlsApi
  fs: FsApi
  platform: string
}

declare global {
  interface Window {
    electron: ElectronAPI
    api: RendererApi
  }
}
