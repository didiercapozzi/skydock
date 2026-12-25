import { spawn } from 'node:child_process'
import { pathExists } from './lib/fs'
import { hasCommand } from './utils'

const PLAYER_COMMAND = 'SKYDOCK_PLAYER_COMMAND'
const FOLDER_COMMAND = 'SKYDOCK_FOLDER_COMMAND'

const GRACE_MS = 4000

const WORD = /(?:"(?:\\["\\]|[^"])*"|'[^']*'|\\["'\\\s]|[^\s"'])+/g
const PIECE = /"((?:\\["\\]|[^"])*)"|'([^']*)'|\\(["'\\\s])/g

const tokenize = (command: string) => {
  if (command.replace(WORD, '').trim()) return null
  return (command.match(WORD) ?? []).map((word) =>
    word.replace(
      PIECE,
      (_, double?: string, single?: string, escaped?: string) =>
        double?.replace(/\\(["\\])/g, '$1') ?? single ?? escaped ?? ''
    )
  )
}

const openerHere = () => {
  if (process.platform === 'darwin') return ['open']
  if (process.platform === 'win32') return ['cmd', '/c', 'start', '']
  return ['xdg-open']
}

const partsOf = (setting: string) => {
  const told = process.env[setting]?.trim()
  return told ? tokenize(told) : openerHere()
}

const displayHint = () =>
  process.env.DISPLAY || process.env.WAYLAND_DISPLAY
    ? ''
    : ' — and there is no DISPLAY set here, so a window has nowhere to open'

const whyItStopped = (program: string, args: string[]) =>
  new Promise<string | undefined>((resolve) => {
    const child = spawn(program, args, { detached: true, stdio: ['ignore', 'ignore', 'pipe'] })
    let complaint = ''
    child.stderr.on('data', (chunk: Buffer) => {
      complaint += chunk.toString()
    })
    const stillOpen = setTimeout(() => {
      child.unref()
      child.stderr.destroy()
      resolve(undefined)
    }, GRACE_MS)
    const ended = (why?: string) => {
      clearTimeout(stillOpen)
      resolve(why)
    }
    child.on('error', (e) => ended(`${program} could not be run: ${e.message}`))
    child.on('exit', (code) => {
      if (code === 0) return ended()
      const said = complaint.trim().split('\n').filter(Boolean).slice(-2).join(' · ')
      const how = `${code === null ? '' : ` (code ${code})`}${said ? `: ${said}` : ''}`
      ended(`${program} stopped straight away${how}${displayHint()}`)
    })
  })

const whyNotOpened = async (setting: string, target: string) => {
  if (!(await pathExists(target))) return `No file at ${target}`
  const [program, ...args] = partsOf(setting) ?? []
  if (!program) return `${setting} has an unbalanced quote — it is read as a shell command line`
  if (!(await hasCommand(program)))
    return `${program} is not on this machine — set ${setting} to what should open it, or open it by hand`
  return whyItStopped(program, [...args, target])
}

const openWith = async (setting: string, target: string) => {
  const reason = await whyNotOpened(setting, target)
  return { opened: !reason, reason }
}

const playerParts = () => partsOf(PLAYER_COMMAND)

const openInPlayer = (file: string) => openWith(PLAYER_COMMAND, file)

/* A folder shown in the machine's own file manager: what opens a folder is what opens a file there — unless
   the person says otherwise, since the player a machine was told to use plays videos and shows no folder. */
const openFolder = (folder: string) => openWith(FOLDER_COMMAND, folder)

export { openFolder, openInPlayer, playerParts }
