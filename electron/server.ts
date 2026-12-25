import { app } from 'electron'
import type { ChildProcessWithoutNullStreams } from 'node:child_process'
import { spawn } from 'node:child_process'
import * as fs from 'node:fs'
import * as path from 'node:path'
import * as readline from 'node:readline'

const TOOLS = {
  SKYDOCK_FFMPEG_PATH: 'ffmpeg',
  SKYDOCK_FFPROBE_PATH: 'ffprobe',
  SKYDOCK_EXIFTOOL_PATH: path.join('exiftool', 'exiftool')
}

const resourcesDir = () =>
  app.isPackaged ? process.resourcesPath : path.join(app.getAppPath(), 'build', 'resources')

const toolsCarried = () =>
  Object.fromEntries(
    Object.entries(TOOLS)
      .map(([variable, tool]) => [
        variable,
        path.join(resourcesDir(), process.platform === 'win32' ? `${tool}.exe` : tool)
      ])
      .filter(([, program]) => fs.existsSync(program))
  )

let server: ChildProcessWithoutNullStreams | null = null

const stopServer = () => {
  server?.stdin.end()
  server = null
}

const startServer = async (outputDir: string) => {
  fs.accessSync(path.parse(outputDir).root)
  fs.mkdirSync(outputDir, { recursive: true })
  const configDir = app.getPath('userData')
  const running = spawn(process.execPath, [path.join(resourcesDir(), 'skydock-server.mjs')], {
    env: {
      UV_THREADPOOL_SIZE: '32',
      ...process.env,
      ...toolsCarried(),
      ELECTRON_RUN_AS_NODE: '1',
      SKYDOCK_STOP_WITH_PARENT: '1',
      SKYDOCK_OUTPUT_DIR: outputDir,
      SKYDOCK_CONFIG_DIR: configDir,
      SKYDOCK_CLIENT_DIR: path.join(resourcesDir(), 'client')
    }
  })
  server = running
  const journal = fs.createWriteStream(path.join(configDir, 'server.log'))
  const heard = (said: string) => {
    console.log(said)
    journal.write(`${said}\n`)
  }
  readline.createInterface(running.stderr).on('line', heard)
  const ready = new Promise<string>((resolve) =>
    readline.createInterface(running.stdout).on('line', (line) => {
      heard(line)
      const port = /^SKYDOCK_READY (\d+)$/.exec(line)?.[1]
      if (port) resolve(`http://127.0.0.1:${port}`)
    })
  )
  const stopped = new Promise<never>((_resolve, reject) => {
    running.on('error', reject)
    running.on('close', (code) => {
      heard(`[SkyDock] the server stopped (${code})`)
      journal.end()
      if (server === running) reject(new Error(`the server stopped (${code})`))
    })
  })
  return { address: await Promise.race([ready, stopped]), stopped }
}

export { startServer, stopServer }
