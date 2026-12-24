import type { WebContents } from 'electron'
import { app, BrowserWindow, nativeTheme, shell } from 'electron'
import * as path from 'node:path'
import { z } from 'zod'
import { jsonText } from '../packages/skydock-scripts/src/lib/json'
import { readSettings, saveSettings } from '../packages/skydock-scripts/src/settings'

const ZOOM_STEPS: Record<string, number> = { '+': 0.1, '=': 0.1, '-': -0.1, _: -0.1 }

const between = (factor: number) => Math.min(3, Math.max(0.5, factor))

const zoomKept = () => {
  const told = Number(
    process.env.SKYDOCK_ZOOM?.trim() || readSettings(app.getPath('userData')).zoom
  )
  return told > 0 ? between(told > 5 ? told / 100 : told) : 1
}

const zoomTo = (contents: WebContents, asked: number) => {
  const factor = Math.round(between(asked) * 10) / 10
  contents.setZoomFactor(factor)
  for (const { webContents } of BrowserWindow.getAllWindows())
    webContents.send('zoom:changed', factor)
  saveSettings({ zoom: Math.round(factor * 100) }, app.getPath('userData')).catch((e: unknown) =>
    console.error(`[SkyDock] the size could not be kept for next time: ${e}`)
  )
  return factor
}

const openOutside = ({ url }: { url: string }) => {
  if (/^https?:/.test(url)) void shell.openExternal(url)
  return { action: 'deny' as const }
}

app.on('browser-window-created', (_event, window) => {
  const { webContents } = window
  const tellMaximized = () => webContents.send('window:maximized', window.isMaximized())
  window.on('maximize', tellMaximized)
  window.on('unmaximize', tellMaximized)
  webContents.setWindowOpenHandler(openOutside)
  webContents.on('before-input-event', (event, { type, control, meta, key }) => {
    const step = ZOOM_STEPS[key]
    if (type !== 'keyDown' || !(control || meta) || (step === undefined && key !== '0')) return
    event.preventDefault()
    zoomTo(webContents, step === undefined ? 1 : webContents.getZoomFactor() + step)
  })
})

const optionsOf = (width: number, height: number) => ({
  title: 'SkyDock',
  width,
  height,
  minWidth: 900,
  minHeight: 600,
  autoHideMenuBar: true,
  frame: false,
  backgroundColor: nativeTheme.shouldUseDarkColors ? '#0a1119' : '#f8fbfe',
  webPreferences: {
    preload: path.join(app.getAppPath(), 'build', 'electron', 'preload.cjs'),
    zoomFactor: zoomKept()
  }
})

const previewSchema = jsonText.pipe(z.object({ window: z.literal('preview') }))

const isPreview = (asked: string, board: string) => {
  const { origin, searchParams } = new URL(asked)
  return origin === new URL(board).origin && previewSchema.safeParse(searchParams.get('q')).success
}

const raise = (window: BrowserWindow) => {
  if (window.isMinimized()) window.restore()
  window.show()
  window.setAlwaysOnTop(true)
  window.moveTop()
  window.focus()
  window.setAlwaysOnTop(false)
}

const openWindow = (address: string) => {
  const window = new BrowserWindow(optionsOf(1440, 900))
  window.webContents.setWindowOpenHandler((asked) => {
    if (!isPreview(asked.url, window.webContents.getURL())) return openOutside(asked)
    const preview = BrowserWindow.getAllWindows().find((one) => one !== window)
    if (!preview) return { action: 'allow', overrideBrowserWindowOptions: optionsOf(1360, 880) }
    void preview.loadURL(asked.url)
    raise(preview)
    return { action: 'deny' }
  })
  void window.loadURL(address)
  console.log(`[SkyDock] the window is open on ${address}`)
  return window
}

export { openWindow, raise, zoomTo }
