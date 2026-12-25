import { app, BrowserWindow, dialog, ipcMain, Menu } from 'electron'
import * as fs from 'node:fs'
import * as path from 'node:path'
import { pathToFileURL } from 'node:url'
import { readSettings } from '../packages/skydock-scripts/src/settings'
import { startServer, stopServer } from './server'
import { offerUpdate } from './updates'
import { openWindow, raise, zoomTo } from './windows'
import { words } from './words'
import { keepAwakeWhileWorking, mayStop } from './working'

app.setPath('userData', path.join(app.getPath('appData'), 'ch.skydock.app'))

if (fs.existsSync('/.dockerenv')) {
  app.disableHardwareAcceleration()
  app.commandLine.appendSwitch('enable-unsafe-swiftshader')
}

const DEVELOPMENT = process.env.SKYDOCK_DEV_URL?.trim()

const WELCOME = pathToFileURL(path.join(app.getAppPath(), 'build', 'electron', 'welcome.html')).href

const workFolder = () => readSettings(app.getPath('userData')).outputDir?.trim()

let leaving = false

const show = (address: string, into?: BrowserWindow) => {
  if (into && !into.isDestroyed()) {
    void into.loadURL(address)
    return into
  }
  const window = openWindow(address)
  keepAwakeWhileWorking(window)
  window.on('close', (event) => {
    if (leaving) return
    event.preventDefault()
    void mayStop(window, 'closing').then((agreed) => {
      if (!agreed) return
      leaving = true
      window.close()
    })
  })
  return window
}

const openBoard = async (folder: string, into?: BrowserWindow): Promise<void> => {
  let opened: BrowserWindow | undefined
  try {
    const { address, stopped } = await startServer(folder)
    opened = show(address, into)
    await stopped
  } catch (e) {
    console.error(`[SkyDock] ${e}`)
    for (const window of BrowserWindow.getAllWindows())
      if (opened && window !== opened) window.destroy()
    const said = await words()
    const { response } = await dialog.showMessageBox({
      type: 'error',
      title: opened ? said.stopped : said.unreachable,
      message: opened ? `${said.stopped}.` : `${said.unreachable}: ${folder}`,
      detail: opened ? said.whatIsLost : said.unreachableWhy,
      buttons: [said.tryAgain, said.anotherFolder, said.quit],
      defaultId: 0,
      cancelId: 2
    })
    const window = opened ?? into
    if (response === 0) return openBoard(folder, window)
    if (response === 1) show(WELCOME, window)
    else app.quit()
  }
}

const pickFolder = async (window: BrowserWindow, title: string, defaultPath?: string) => {
  const { filePaths } = await dialog.showOpenDialog(window, {
    title,
    defaultPath,
    properties: ['openDirectory', 'createDirectory']
  })
  return filePaths[0] ?? null
}

const suggestedFolder = () => {
  try {
    return path.join(app.getPath('videos'), 'SkyDock')
  } catch {
    return path.join(app.getPath('home'), 'SkyDock')
  }
}

const spaceFree = (folder: string): number | null => {
  try {
    const { bavail, bsize } = fs.statfsSync(folder)
    return bavail * bsize
  } catch {
    const above = path.dirname(folder)
    return above === folder ? null : spaceFree(above)
  }
}

const aboutFolder = (folder: string) => ({
  folder,
  free: spaceFree(folder),
  found: fs.existsSync(path.join(folder, 'manifest.json'))
})

const windowOf = ({ sender }: Electron.IpcMainEvent | Electron.IpcMainInvokeEvent) =>
  BrowserWindow.fromWebContents(sender)

const onWelcome = (channel: string, answer: (window: BrowserWindow, asked: unknown) => unknown) =>
  ipcMain.handle(`welcome:${channel}`, (event, asked: unknown) => {
    const window = windowOf(event)
    return window && event.sender.getURL().startsWith(WELCOME) ? answer(window, asked) : null
  })

onWelcome('suggested', () => aboutFolder(suggestedFolder()))
onWelcome('choose', async (window) => {
  const suggested = suggestedFolder()
  const at = fs.existsSync(suggested) ? suggested : path.dirname(suggested)
  const chosen = await pickFolder(window, (await words()).keepWhere, at)
  return chosen && aboutFolder(chosen)
})
onWelcome('open', (window, folder) => {
  if (typeof folder === 'string') void openBoard(folder, window)
})

ipcMain.handle('work-folder:choose', async (event) => {
  const window = windowOf(event)
  const said = await words()
  if (DEVELOPMENT) return { refused: said.development }
  if (!window || !(await mayStop(window, 'moving'))) return { chosen: null }
  const current = workFolder()
  const chosen = await pickFolder(window, said.workWhere, current)
  if (!chosen || chosen === current) return { chosen: null }
  stopServer()
  void openBoard(chosen, window)
  return { chosen }
})

ipcMain.handle('window:state', (event) => windowOf(event)?.isMaximized() ?? false)
ipcMain.on('window:minimize', (event) => windowOf(event)?.minimize())
ipcMain.on('window:toggle-maximize', (event) => {
  const window = windowOf(event)
  if (window?.isMaximized()) window.unmaximize()
  else window?.maximize()
})
ipcMain.on('window:close', (event) => windowOf(event)?.close())

ipcMain.handle('zoom:get', ({ sender }) => sender.getZoomFactor())
ipcMain.handle('zoom:set', ({ sender }, asked: unknown) =>
  zoomTo(sender, Number(asked) || sender.getZoomFactor())
)

const start = async () => {
  await app.whenReady()
  Menu.setApplicationMenu(
    process.platform === 'darwin'
      ? Menu.buildFromTemplate([
          { role: 'appMenu' },
          { role: 'editMenu' },
          { role: 'viewMenu' },
          { role: 'windowMenu' }
        ])
      : null
  )
  const folder = workFolder()
  if (DEVELOPMENT) show(DEVELOPMENT)
  else if (folder) void openBoard(folder)
  else show(WELCOME)
  if (app.isPackaged && !DEVELOPMENT)
    offerUpdate(
      async () => {
        const [window] = BrowserWindow.getAllWindows()
        return !window || mayStop(window, 'installing')
      },
      () => {
        leaving = true
        stopServer()
      }
    )
}

if (app.requestSingleInstanceLock()) void start()
else app.quit()

app.on('second-instance', () => {
  const [window] = BrowserWindow.getAllWindows()
  if (window) raise(window)
})
app.on('window-all-closed', () => app.quit())
app.on('before-quit', (event) => {
  const [window] = BrowserWindow.getAllWindows()
  if (leaving || !window) {
    stopServer()
    return
  }
  event.preventDefault()
  void mayStop(window, 'quitting').then((agreed) => {
    if (!agreed) return
    leaving = true
    app.quit()
  })
})
