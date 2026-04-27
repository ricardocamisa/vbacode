import { ElectronAPI } from '@electron-toolkit/preload'
import type { FileSession } from '../shared/vba'

interface WindowControlsApi {
  minimize: () => Promise<void>
  toggleMaximize: () => Promise<boolean>
  close: () => Promise<void>
  isMaximized: () => Promise<boolean>
  setOverlayTheme: (mode: 'dark' | 'light') => void
  subscribeWindowState: (callback: (isMaximized: boolean) => void) => () => void
}

interface VbaModule {
  name: string
  content: string
  type: 'module' | 'class' | 'form' | 'excel'
}

interface VbaApi {
  parseFile: (buffer: Uint8Array) => Promise<VbaModule[]>
  parseFilePath: (path: string) => Promise<FileSession>
  saveFilePath: (session: FileSession) => Promise<FileSession>
}

interface RendererApi {
  window: WindowControlsApi
  vba: VbaApi
  platform: string
}

declare global {
  interface Window {
    electron: ElectronAPI
    api: RendererApi
  }
}
