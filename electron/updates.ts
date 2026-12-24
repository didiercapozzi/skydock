import { app, dialog, shell } from 'electron'
import updater from 'electron-updater'
import { spawn } from 'node:child_process'
import { z } from 'zod'
import { words } from './words'

const RELEASES = 'https://github.com/didiercapozzi/skydock/releases/latest'

const debToInstall = z.object({ installerPath: z.string().endsWith('.deb') })

const installDeb = (file: string) =>
  new Promise<boolean>((resolve) => {
    const install = spawn(
      'pkexec',
      ['/bin/bash', '-c', 'dpkg -i "$0" || apt-get install -f -y', file],
      { stdio: 'ignore' }
    )
    install.on('error', () => resolve(false))
    install.on('close', (code) => resolve(code === 0))
  })

const agreed = async (
  message: string,
  detail: string,
  buttons: [string, string],
  type: 'info' | 'error' = 'info'
) => {
  const { response } = await dialog.showMessageBox({
    type,
    title: (await words()).aNewOne,
    message,
    detail,
    buttons,
    defaultId: 0,
    cancelId: 1
  })
  return response === 0
}

const offerThePage = async (version: string) => {
  const said = await words()
  if (
    await agreed(said.isOut(version, app.getVersion()), said.howOnMac, [
      said.openPage,
      said.nextTime
    ])
  )
    await shell.openExternal(RELEASES)
}

const install = async (version: string, mayInstall: () => Promise<boolean>, leave: () => void) => {
  const said = await words()
  if (
    !(await agreed(said.isReady(version), said.aMoment, [said.installNow, said.nextTime])) ||
    !(await mayInstall())
  )
    return
  const deb = debToInstall.safeParse(updater.autoUpdater)
  if (!deb.success) {
    leave()
    updater.autoUpdater.quitAndInstall()
  } else if (await installDeb(deb.data.installerPath)) {
    app.relaunch()
    leave()
    app.quit()
  } else if (
    await agreed(said.notInstalled(version), said.fromItsPage, [said.openPage, said.close], 'error')
  )
    await shell.openExternal(RELEASES)
}

const offerUpdate = (mayInstall: () => Promise<boolean>, leave: () => void) => {
  const { autoUpdater } = updater
  const onMac = process.platform === 'darwin'
  autoUpdater.autoDownload = !onMac
  autoUpdater.autoInstallOnAppQuit = false
  autoUpdater.on('error', (e) => console.log(`[SkyDock] could not ask about new versions: ${e}`))
  if (onMac) autoUpdater.on('update-available', ({ version }) => void offerThePage(version))
  autoUpdater.on('update-downloaded', ({ version }) => void install(version, mayInstall, leave))
  autoUpdater.checkForUpdates().catch(() => undefined)
}

export { offerUpdate }
