import { app, shell, BrowserWindow, Menu } from 'electron'
import path from 'path'
import { initBackend } from './ipc'
import { setDataDir } from './paths'
import { parseCliArgs, reportScheduledMaintenance, reportScheduledRun } from './cli'

const WIDTH = 1200
const HEIGHT = 780
// SAVR is a desktop-only app. Keep a floor that fits the four-column desktop layout.
const MIN_WIDTH = 1000
const MIN_HEIGHT = 640

app.setName('SAVR')

// Tests and development runs can keep their data and caches out of the user's profile.
const dataDirOverride = process.env['SAVR_USER_DATA_DIR']
if (dataDirOverride) app.setPath('userData', dataDirOverride)

function createWindow(): void {
  const icon = app.isPackaged
    ? path.join(process.resourcesPath, 'icon.png')
    : path.join(__dirname, '../../build/icon.png')

  const win = new BrowserWindow({
    width: WIDTH,
    height: HEIGHT,
    minWidth: MIN_WIDTH,
    minHeight: MIN_HEIGHT,
    autoHideMenuBar: true,
    title: 'SAVR',
    icon,
    show: false,
    backgroundColor: '#f5f1e7',
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  })

  win.once('ready-to-show', () => win.show())

  win.webContents.setWindowOpenHandler((details) => {
    if (/^https?:\/\//.test(details.url)) void shell.openExternal(details.url)
    return { action: 'deny' }
  })
  win.webContents.on('will-navigate', (event, url) => {
    if (url !== win.webContents.getURL()) event.preventDefault()
  })

  if (process.env['ELECTRON_RENDERER_URL']) {
    win.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    win.loadFile(path.join(__dirname, '../renderer/index.html'))
  }
}

app.whenReady().then(async () => {
  setDataDir(app.getPath('userData'))
  initBackend()

  const cli = parseCliArgs(process.argv)
  if (cli.runSet) {
    // Headless mode: a systemd timer asks for one backup set, then the process exits.
    const exitCode = await reportScheduledRun(cli.runSet)
    app.exit(exitCode)
    return
  }
  if (cli.maintenance) {
    // Headless mode: a systemd timer asks for one repository maintenance run.
    const exitCode = await reportScheduledMaintenance(cli.maintenance)
    app.exit(exitCode)
    return
  }

  Menu.setApplicationMenu(null)
  createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
