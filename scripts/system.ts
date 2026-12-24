import { execFileSync } from 'node:child_process'
import * as crypto from 'node:crypto'
import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'

const SYSTEMS: Record<string, string> = {
  'linux-x64': 'x86_64-unknown-linux-gnu',
  'linux-arm64': 'aarch64-unknown-linux-gnu',
  'darwin-x64': 'x86_64-apple-darwin',
  'darwin-arm64': 'aarch64-apple-darwin',
  'win32-x64': 'x86_64-pc-windows-msvc'
}

const systemBuiltFor = () => {
  const told = process.env.SKYDOCK_TARGET?.trim()
  if (told) return told
  const itself = `${process.platform}-${process.arch}`
  const known = SYSTEMS[itself]
  if (!known) throw new Error(`SkyDock is not made for ${itself}`)
  return known
}

const forWindows = (system: string) => system.includes('windows')

const TOOLS = ['ffmpeg', 'ffprobe']

const programIn = (folder: string, tool: string, system: string) =>
  path.join(folder, forWindows(system) ? `${tool}.exe` : tool)

const sayDigest = (name: string, file: string) => {
  const digest = crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex')
  console.error(`[SkyDock] ${name}\n           sha256 ${digest}`)
}

const placeProgram = (source: string, target: string, system: string) => {
  fs.copyFileSync(source, target)
  if (!forWindows(system)) fs.chmodSync(target, 0o755)
  sayDigest(`${path.basename(target)} ← ${source}`, target)
}

const ATTEMPTS = 5

const fetched = async (from: string) => {
  for (let attempt = 1; ; attempt++) {
    const answer = await fetch(from).catch(() => null)
    if (answer?.ok) return answer
    const status = answer?.status ?? 0
    if (attempt === ATTEMPTS || (status !== 0 && status !== 429 && status < 500))
      throw new Error(`${from} answered ${status || 'nothing'}`)
    const told = Number(answer?.headers.get('retry-after'))
    const seconds = Number.isFinite(told) && told > 0 ? told : Math.min(60, 5 * 2 ** attempt)
    console.error(`> ${from} answered ${status || 'nothing'}, again in ${seconds} s`)
    await wait(seconds * 1000)
  }
}

const unpackProgram = () => {
  const itsOwn = path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe')
  return process.platform === 'win32' && fs.existsSync(itsOwn) ? itsOwn : 'tar'
}

const withUnpacked = async (from: string, take: (folder: string) => void) => {
  const staging = fs.mkdtempSync(path.join(os.tmpdir(), 'skydock-fetched-'))
  const archive = path.join(staging, 'archive')
  const folder = path.join(staging, 'unpacked')
  try {
    console.error(`> fetching ${from}`)
    fs.writeFileSync(archive, Buffer.from(await (await fetched(from)).arrayBuffer()))
    fs.mkdirSync(folder)
    execFileSync(unpackProgram(), ['-xf', archive, '-C', folder], {
      stdio: ['ignore', 2, 'inherit']
    })
    take(folder)
  } finally {
    fs.rmSync(staging, { recursive: true, force: true })
  }
}

export {
  fetched,
  forWindows,
  placeProgram,
  programIn,
  sayDigest,
  systemBuiltFor,
  TOOLS,
  withUnpacked
}
