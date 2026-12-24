import type { BrowserWindow } from 'electron'
import { dialog, powerSaveBlocker } from 'electron'
import { z } from 'zod'
import { language, words } from './words'

const KEEP_AWAKE_CHECK_MS = 5000

const busySchema = z.object({ running: z.string(), ifStopped: z.array(z.string()) })

const workGoing = async (window: BrowserWindow) => {
  try {
    const answer = await fetch(new URL('/api/busy', window.webContents.getURL()), {
      headers: { 'Accept-Language': await language() },
      signal: AbortSignal.timeout(2000)
    })
    return busySchema.parse(await answer.json())
  } catch {
    return null
  }
}

type Doing = 'closing' | 'quitting' | 'installing' | 'moving'

const mayStop = async (window: BrowserWindow, doing: Doing) => {
  const going = await workGoing(window)
  if (!going) return true
  const said = await words()
  const { response } = await dialog.showMessageBox(window, {
    type: 'warning',
    title: said.working,
    message: `${going.running}.`,
    detail: `${said[doing].stops} ${going.ifStopped.join(' ') || said.whatIsLost}`,
    buttons: [said.keepWorking, said[doing].anyway],
    defaultId: 0,
    cancelId: 0
  })
  return response === 1
}

const keepAwakeWhileWorking = (window: BrowserWindow) => {
  let awake: number | null = null
  const letSleep = () => {
    if (awake !== null) powerSaveBlocker.stop(awake)
    awake = null
  }
  const look = async () => {
    const going = await workGoing(window)
    if (window.isDestroyed() || !going) letSleep()
    else awake ??= powerSaveBlocker.start('prevent-app-suspension')
  }
  const timer = setInterval(() => void look(), KEEP_AWAKE_CHECK_MS)
  window.on('closed', () => {
    clearInterval(timer)
    letSleep()
  })
}

export { keepAwakeWhileWorking, mayStop }
