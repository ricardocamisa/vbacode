import { app, shell, BrowserWindow, ipcMain, dialog } from 'electron'
import { join } from 'path'
import { electronApp, optimizer, is } from '@electron-toolkit/utils'
import icon from '../../resources/icon.png?asset'
import { readFile, writeFile } from 'fs/promises'

function createWindow(): void {
  // Create the browser window.
  const mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    show: false,
    frame: false,
    titleBarStyle: 'hidden',
    titleBarOverlay:
      process.platform === 'win32'
        ? {
            color: '#00000000', // Transparent to show our background
            symbolColor: '#ffffff',
            height: 40
          }
        : false,
    autoHideMenuBar: true,
    ...(process.platform === 'linux' ? { icon } : {}),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false
    }
  })

  mainWindow.on('ready-to-show', () => {
    mainWindow.show()
  })

  mainWindow.webContents.setWindowOpenHandler((details) => {
    shell.openExternal(details.url)
    return { action: 'deny' }
  })

  // HMR for renderer base on electron-vite cli.
  // Load the remote URL for development or the local html file for production.
  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

// This method will be called when Electron has finished
// initialization and is ready to create browser windows.
// Some APIs can only be used after this event occurs.
app.whenReady().then(() => {
  // Set app user model id for windows
  electronApp.setAppUserModelId('com.electron')

  // Default open or close DevTools by F12 in development
  // and ignore CommandOrControl + R in production.
  // see https://github.com/alex8088/electron-toolkit/tree/master/packages/utils
  app.on('browser-window-created', (_, window) => {
    optimizer.watchWindowShortcuts(window)
  })

  // IPC handlers
  ipcMain.on('ping', () => console.log('pong'))

  ipcMain.handle('window:minimize', (event) => {
    BrowserWindow.fromWebContents(event.sender)?.minimize()
  })

  ipcMain.handle('window:toggle-maximize', (event) => {
    const win = BrowserWindow.fromWebContents(event.sender)
    if (!win) return false
    if (win.isMaximized()) {
      win.unmaximize()
      return false
    }
    win.maximize()
    return true
  })

  ipcMain.handle('window:close', (event) => {
    BrowserWindow.fromWebContents(event.sender)?.close()
  })

  ipcMain.handle('window:is-maximized', (event) => {
    const win = BrowserWindow.fromWebContents(event.sender)
    return win?.isMaximized() ?? false
  })

  ipcMain.on('window:subscribe-state', (event) => {
    const win = BrowserWindow.fromWebContents(event.sender)
    if (!win) return
    const sendState = (): void => event.sender.send('window:maximized-changed', win.isMaximized())
    win.on('maximize', sendState)
    win.on('unmaximize', sendState)
    sendState()
    event.sender.once('destroyed', () => {
      win.removeListener('maximize', sendState)
      win.removeListener('unmaximize', sendState)
    })
  })

  ipcMain.on('window:set-overlay-theme', (event, mode: 'dark' | 'light') => {
    const win = BrowserWindow.fromWebContents(event.sender)
    if (!win) return

    if (process.platform === 'win32') {
      win.setTitleBarOverlay({
        color: '#00000000',
        symbolColor: mode === 'dark' ? '#ffffff' : '#000000',
        height: 40
      })
    }
  })
  ipcMain.handle('fs:read-file', async (_event, filePath: string) => {
    const buffer = await readFile(filePath)
    return new Uint8Array(buffer)
  })

  ipcMain.handle('fs:write-file', async (_event, filePath: string, data: Uint8Array) => {
    await writeFile(filePath, Buffer.from(data))
  })

  ipcMain.handle('fs:open-dialog', async () => {
    const result = await dialog.showOpenDialog({
      title: 'Open Excel VBA Project',
      filters: [{ name: 'Excel with Macros', extensions: ['xlsm', 'xlam', 'xls', 'xlsb'] }],
      properties: ['openFile']
    })
    if (result.canceled || result.filePaths.length === 0) return null
    const filePath = result.filePaths[0]
    const buffer = await readFile(filePath)
    return { filePath, buffer: Array.from(new Uint8Array(buffer)) }
  })

  createWindow()

  app.on('activate', function () {
    // On macOS it's common to re-create a window in the app when the
    // dock icon is clicked and there are no other windows open.
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

// Quit when all windows are closed, except on macOS.
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})
