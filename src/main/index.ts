import {
  app,
  clipboard,
  shell,
  BrowserWindow,
  ipcMain,
  session,
  type IpcMainEvent,
  type IpcMainInvokeEvent
} from 'electron'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { electronApp, optimizer, is } from '@electron-toolkit/utils'
import icon from '../../resources/icon.png?asset'
import {
  IPC,
  type AiChatRequest,
  type AiInlineRequest,
  type ExportModuleRequest,
  type SaveProjectRequest,
  type SettingsUpdate,
  type VbeRunRequest
} from '../shared/api'
import {
  closeProject,
  exportAddin,
  exportAllModules,
  exportModule,
  importModules,
  listBackups,
  openProjectDialog,
  openProjectInExcel,
  openProjectPath,
  restoreBackup,
  saveProject
} from './services/projects'
import { cancel, clearCache, completeInline, streamChat } from './services/ai'
import { importWebFolder, readWebFolder, saveWebFile } from './services/webExtension'
import {
  installExtensionFolder,
  listExtensions,
  removeExtension,
  setExtensionEnabled
} from './services/extensions'
import {
  installSkillFolder,
  listSkills,
  readSkill,
  removeSkill,
  setSkillEnabled,
  skillContext
} from './services/skills'
import {
  clearGitHubToken,
  commitProject,
  githubStatus,
  listRepositories,
  openGitHubUrl,
  pushProject,
  setGitHubToken,
  sourceControlStatus
} from './services/github'
import { vbeRun, vbeStatus } from './services/vbe'
import { currentProjectInfo } from './services/projects'
import { recentProjects, setApiKey, snapshot, updateSettings } from './services/settings'

let mainWindow: BrowserWindow | null = null

function isTrustedUrl(url: string): boolean {
  if (!url) return false
  const devUrl = process.env['ELECTRON_RENDERER_URL']
  if (is.dev && devUrl) {
    try {
      return new URL(url).origin === new URL(devUrl).origin
    } catch {
      return false
    }
  }
  try {
    const expected = pathToFileURL(join(__dirname, '../renderer/index.html')).href
    return url.split('#')[0] === expected
  } catch {
    return false
  }
}

function assertTrustedSender(event: IpcMainInvokeEvent | IpcMainEvent): void {
  const frame = event.senderFrame
  if (!frame || frame.isDestroyed() || !isTrustedUrl(frame.url)) {
    throw new Error('Pedido IPC recusado: remetente não autorizado.')
  }
}

function trustedWindow(event: IpcMainInvokeEvent | IpcMainEvent): BrowserWindow | null {
  assertTrustedSender(event)
  return BrowserWindow.fromWebContents(event.sender)
}

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 980,
    minHeight: 640,
    show: false,
    // Frameless titlebar com controlos nativos do Windows. O renderer só
    // desenha os botões em plataformas onde o overlay não existe.
    frame: false,
    titleBarStyle: 'hidden',
    titleBarOverlay:
      process.platform === 'win32'
        ? { color: '#00000000', symbolColor: '#ffffff', height: 44 }
        : false,
    backgroundColor: '#0b0f0d',
    autoHideMenuBar: true,
    ...(process.platform === 'linux' ? { icon } : {}),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: true,
      spellcheck: false
    }
  })

  mainWindow.on('ready-to-show', () => mainWindow?.show())

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (isTrustedUrl(url)) return { action: 'deny' }
    if (/^https?:/i.test(url)) void shell.openExternal(url)
    return { action: 'deny' }
  })

  mainWindow.webContents.on('will-attach-webview', (event) => event.preventDefault())

  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (!isTrustedUrl(url)) event.preventDefault()
  })

  mainWindow.webContents.on('will-redirect', (event, url) => {
    if (!isTrustedUrl(url)) event.preventDefault()
  })

  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    void mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    void mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

function send(window: BrowserWindow | null, channel: string, payload: unknown): void {
  if (window && !window.isDestroyed()) window.webContents.send(channel, payload)
}

function registerWindowIpc(): void {
  ipcMain.handle('window:minimize', (event) => {
    assertTrustedSender(event)
    return BrowserWindow.fromWebContents(event.sender)?.minimize()
  })
  ipcMain.handle('window:toggle-maximize', (event) => {
    const win = trustedWindow(event)
    if (!win) return false
    if (win.isMaximized()) {
      win.unmaximize()
      return false
    }
    win.maximize()
    return true
  })
  ipcMain.handle('window:close', (event) => {
    assertTrustedSender(event)
    return BrowserWindow.fromWebContents(event.sender)?.close()
  })
  ipcMain.handle('window:is-maximized', (event) => {
    assertTrustedSender(event)
    return BrowserWindow.fromWebContents(event.sender)?.isMaximized() ?? false
  })
  ipcMain.on('window:subscribe-state', (event) => {
    if (!isTrustedUrl(event.senderFrame?.url ?? '')) return
    const win = BrowserWindow.fromWebContents(event.sender)
    if (!win) return
    const state = (): void => {
      if (!win.isDestroyed()) win.webContents.send('window:maximized-changed', win.isMaximized())
    }
    win.on('maximize', state)
    win.on('unmaximize', state)
    state()
    event.sender.once('destroyed', () => {
      win.removeListener('maximize', state)
      win.removeListener('unmaximize', state)
    })
  })
  ipcMain.on('window:set-overlay-theme', (event, mode: 'dark' | 'light') => {
    if (!isTrustedUrl(event.senderFrame?.url ?? '')) return
    if (mode !== 'dark' && mode !== 'light') return
    const win = BrowserWindow.fromWebContents(event.sender)
    if (win && process.platform === 'win32') {
      win.setTitleBarOverlay({
        color: '#00000000',
        symbolColor: mode === 'dark' ? '#ffffff' : '#000000',
        height: 44
      })
    }
  })
}

function registerAppIpc(): void {
  ipcMain.handle(IPC.projectOpen, (event) => {
    assertTrustedSender(event)
    return openProjectDialog()
  })
  ipcMain.handle(IPC.projectOpenPath, (event, path: unknown) => {
    assertTrustedSender(event)
    if (typeof path !== 'string' || !path || path.length > 4096 || path.includes('\u0000')) {
      throw new Error('Caminho inválido.')
    }
    return openProjectPath(path)
  })
  ipcMain.handle(IPC.projectSave, (event, request: SaveProjectRequest) => {
    assertTrustedSender(event)
    if (!request || !Array.isArray(request.modules)) throw new Error('Pedido de gravação inválido.')
    return saveProject(request)
  })
  ipcMain.handle(IPC.projectClose, (event) => {
    assertTrustedSender(event)
    return closeProject()
  })
  ipcMain.handle(IPC.projectRecent, (event) => {
    assertTrustedSender(event)
    return recentProjects()
  })
  ipcMain.handle(IPC.projectBackups, (event) => {
    assertTrustedSender(event)
    return listBackups()
  })
  ipcMain.handle(IPC.projectRestoreBackup, (event, path: unknown) => {
    assertTrustedSender(event)
    if (typeof path !== 'string' || !path || path.length > 4096 || path.includes('\u0000')) {
      throw new Error('Caminho de cópia inválido.')
    }
    return restoreBackup(path)
  })
  ipcMain.handle(IPC.projectExportAddin, (event) => {
    assertTrustedSender(event)
    return exportAddin()
  })
  ipcMain.handle(IPC.projectOpenInExcel, (event) => {
    assertTrustedSender(event)
    return openProjectInExcel()
  })
  ipcMain.handle(IPC.modulesImport, (event) => {
    assertTrustedSender(event)
    return importModules()
  })
  ipcMain.handle(IPC.moduleExport, (event, request: ExportModuleRequest) => {
    assertTrustedSender(event)
    if (
      !request ||
      typeof request.fileName !== 'string' ||
      typeof request.text !== 'string' ||
      request.fileName.length > 128 ||
      request.text.length > 64 * 1024 * 1024
    ) {
      throw new Error('Pedido de exportação inválido.')
    }
    return exportModule(request)
  })
  ipcMain.handle(IPC.moduleExportAll, (event, modules: unknown) => {
    assertTrustedSender(event)
    if (!Array.isArray(modules) || modules.length > 5000) {
      throw new Error('Lista de módulos inválida para exportação.')
    }
    for (const module of modules) {
      if (
        !module ||
        typeof module.name !== 'string' ||
        typeof module.content !== 'string' ||
        !Array.isArray(module.attributes)
      ) {
        throw new Error('Módulo inválido para exportação.')
      }
    }
    return exportAllModules(modules as Parameters<typeof exportAllModules>[0])
  })
  ipcMain.handle(IPC.vbeStatus, (event) => {
    assertTrustedSender(event)
    return vbeStatus()
  })
  ipcMain.handle(IPC.vbeRun, (event, request: VbeRunRequest) => {
    assertTrustedSender(event)
    if (!request || (request.mode !== 'compile' && request.mode !== 'run')) {
      throw new Error('Pedido VBE inválido.')
    }
    if (
      request.mode === 'run' &&
      (typeof request.macro !== 'string' || request.macro.length > 64)
    ) {
      throw new Error('Macro inválida.')
    }
    return vbeRun(request)
  })

  ipcMain.handle(IPC.settingsGet, (event) => {
    assertTrustedSender(event)
    return snapshot()
  })
  ipcMain.handle(IPC.settingsUpdate, (event, update: SettingsUpdate) => {
    assertTrustedSender(event)
    if (!update || typeof update !== 'object' || Array.isArray(update)) {
      throw new Error('Configuração inválida.')
    }
    updateSettings(update)
    return snapshot()
  })
  ipcMain.handle(IPC.settingsSetKey, (event, provider: string, key: string) => {
    assertTrustedSender(event)
    const allowed = ['openai', 'gemini', 'anthropic', 'custom']
    if (!allowed.includes(provider)) throw new Error('Fornecedor desconhecido.')
    if (typeof key !== 'string' || key.length > 4096) throw new Error('Chave inválida.')
    setApiKey(provider as 'openai' | 'gemini' | 'anthropic' | 'custom', key.trim())
    return snapshot()
  })
  ipcMain.handle(IPC.settingsClearKey, (event, provider: string) => {
    assertTrustedSender(event)
    if (!['openai', 'gemini', 'anthropic', 'custom'].includes(provider)) {
      throw new Error('Fornecedor desconhecido.')
    }
    setApiKey(provider as 'openai' | 'gemini' | 'anthropic' | 'custom', '')
    return snapshot()
  })

  ipcMain.handle(IPC.aiChat, (event, request: AiChatRequest) => {
    assertTrustedSender(event)
    const win = BrowserWindow.fromWebContents(event.sender)
    if (
      !request?.requestId ||
      typeof request.requestId !== 'string' ||
      !Array.isArray(request.messages)
    ) {
      throw new Error('Pedido de IA inválido.')
    }
    void streamChat(
      request,
      (delta) => send(win, IPC.aiChunk, { requestId: request.requestId, delta }),
      (usage) => send(win, IPC.aiChunk, { requestId: request.requestId, done: true, usage }),
      (error) => send(win, IPC.aiChunk, { requestId: request.requestId, done: true, error })
    )
    return { accepted: true }
  })
  ipcMain.handle(IPC.aiInline, (event, request: AiInlineRequest) => {
    assertTrustedSender(event)
    if (!request || typeof request !== 'object' || Array.isArray(request)) {
      throw new Error('Pedido de sugestão inválido.')
    }
    return completeInline(request)
  })
  ipcMain.handle(IPC.aiCancel, (event, requestId: string) => {
    assertTrustedSender(event)
    if (typeof requestId !== 'string' || requestId.length > 128) throw new Error('Pedido inválido.')
    return cancel(requestId)
  })
  ipcMain.handle(IPC.aiClearCache, (event) => {
    assertTrustedSender(event)
    return clearCache()
  })
  ipcMain.handle(IPC.appInfo, (event) => {
    assertTrustedSender(event)
    return {
      version: app.getVersion(),
      electron: process.versions.electron,
      chrome: process.versions.chrome,
      node: process.versions.node,
      platform: process.platform,
      project: currentProjectInfo()
    }
  })
  ipcMain.handle(IPC.appCopyText, (event, text: string) => {
    assertTrustedSender(event)
    if (typeof text !== 'string' || text.length > 64_000) throw new Error('Texto inválido.')
    clipboard.writeText(text)
  })

  ipcMain.handle(IPC.webImportFolder, (event) => {
    const win = trustedWindow(event)
    return importWebFolder(win)
  })

  ipcMain.handle(IPC.webReadFolder, (event, token: unknown) => {
    assertTrustedSender(event)
    if (typeof token !== 'string' || token.length > 80) throw new Error('Token inválido.')
    return readWebFolder(token)
  })

  ipcMain.handle(
    IPC.webSaveFile,
    (event, token: unknown, relativePath: unknown, content: unknown) => {
      assertTrustedSender(event)
      if (typeof token !== 'string' || token.length > 80) throw new Error('Token inválido.')
      if (typeof relativePath !== 'string' || relativePath.length > 240) {
        throw new Error('Caminho inválido.')
      }
      if (typeof content !== 'string') throw new Error('Conteúdo inválido.')
      return saveWebFile(token, relativePath, content)
    }
  )

  ipcMain.handle(IPC.extensionsList, (event) => {
    assertTrustedSender(event)
    return listExtensions()
  })

  ipcMain.handle(IPC.extensionsInstallFolder, (event) => {
    const win = trustedWindow(event)
    return installExtensionFolder(win)
  })

  ipcMain.handle(IPC.extensionsSetEnabled, (event, id: unknown, enabled: unknown) => {
    assertTrustedSender(event)
    if (typeof id !== 'string' || id.length > 80) throw new Error('Extensão inválida.')
    if (typeof enabled !== 'boolean') throw new Error('Estado inválido.')
    return setExtensionEnabled(id, enabled)
  })

  ipcMain.handle(IPC.extensionsRemove, (event, id: unknown) => {
    assertTrustedSender(event)
    if (typeof id !== 'string' || id.length > 80) throw new Error('Extensão inválida.')
    return removeExtension(id)
  })

  ipcMain.handle(IPC.skillsList, (event) => {
    assertTrustedSender(event)
    return listSkills()
  })

  ipcMain.handle(IPC.skillsInstallFolder, (event) => {
    const win = trustedWindow(event)
    return installSkillFolder(win)
  })

  ipcMain.handle(IPC.skillsSetEnabled, (event, id: unknown, enabled: unknown) => {
    assertTrustedSender(event)
    if (typeof id !== 'string' || id.length > 80) throw new Error('Skill inválida.')
    if (typeof enabled !== 'boolean') throw new Error('Estado inválido.')
    return setSkillEnabled(id, enabled)
  })

  ipcMain.handle(IPC.skillsRemove, (event, id: unknown) => {
    assertTrustedSender(event)
    if (typeof id !== 'string' || id.length > 80) throw new Error('Skill inválida.')
    return removeSkill(id)
  })

  ipcMain.handle(IPC.skillsContext, (event) => {
    assertTrustedSender(event)
    return skillContext()
  })

  ipcMain.handle(IPC.skillsRead, (event, id: unknown) => {
    assertTrustedSender(event)
    if (typeof id !== 'string' || id.length > 80) throw new Error('Skill inválida.')
    return readSkill(id)
  })

  ipcMain.handle(IPC.githubStatus, (event) => {
    assertTrustedSender(event)
    return githubStatus()
  })

  ipcMain.handle(IPC.githubSetToken, (event, token: unknown) => {
    assertTrustedSender(event)
    if (typeof token !== 'string' || token.length > 255) throw new Error('Token inválido.')
    return setGitHubToken(token)
  })

  ipcMain.handle(IPC.githubClearToken, (event) => {
    assertTrustedSender(event)
    clearGitHubToken()
  })

  ipcMain.handle(IPC.githubRepositories, (event) => {
    assertTrustedSender(event)
    return listRepositories()
  })

  ipcMain.handle(IPC.githubRepoStatus, (event, path: unknown) => {
    assertTrustedSender(event)
    if (typeof path !== 'string' || path.length > 4096) throw new Error('Projecto inválido.')
    return sourceControlStatus(path)
  })

  ipcMain.handle(IPC.githubCommit, (event, path: unknown, message: unknown) => {
    assertTrustedSender(event)
    if (typeof path !== 'string' || path.length > 4096) throw new Error('Projecto inválido.')
    if (typeof message !== 'string') throw new Error('Mensagem inválida.')
    return commitProject(path, message)
  })

  ipcMain.handle(IPC.githubPush, (event, path: unknown) => {
    assertTrustedSender(event)
    if (typeof path !== 'string' || path.length > 4096) throw new Error('Projecto inválido.')
    return pushProject(path)
  })

  ipcMain.handle(IPC.githubOpenUrl, (event, url: unknown) => {
    assertTrustedSender(event)
    if (typeof url !== 'string') throw new Error('URL inválida.')
    return openGitHubUrl(url)
  })
}

app.enableSandbox()

app.whenReady().then(() => {
  electronApp.setAppUserModelId('pt.vbacode.app')
  session.defaultSession.setPermissionRequestHandler((_webContents, _permission, callback) =>
    callback(false)
  )
  session.defaultSession.setPermissionCheckHandler(() => false)
  app.on('web-contents-created', (_event, contents) => {
    contents.on('will-attach-webview', (event) => event.preventDefault())
  })
  app.on('browser-window-created', (_, window) => optimizer.watchWindowShortcuts(window))
  registerWindowIpc()
  registerAppIpc()
  createWindow()
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
