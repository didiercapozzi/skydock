import { statfs } from 'node:fs/promises'
import { every } from './lib/watching'
import { lastSaid, publish } from './live'

const GB = 1024 ** 3
const LOW_BYTES = 5 * GB
const FULL_BYTES = 1 * GB
const CHANGE_BYTES = 256 * 1024 ** 2
const EVERY_MS = 10_000

const levelOf = (free: number): 'full' | 'low' | 'ok' =>
  free < FULL_BYTES ? 'full' : free < LOW_BYTES ? 'low' : 'ok'

const diskSpace = async (dir: string) => {
  try {
    const stats = await statfs(dir)
    const free = stats.bavail * stats.bsize
    return { free, total: stats.blocks * stats.bsize, level: levelOf(free) }
  } catch {
    return null
  }
}

declare global {
  var skydockDiskWatch: (() => void) | undefined
}

const lookAtDisk = async (dir: string) => {
  const now = await diskSpace(dir)
  const said = lastSaid('disk')
  if (!now) return
  if (said?.kind === 'disk' && said.level === now.level && said.total === now.total)
    if (Math.abs(said.free - now.free) < CHANGE_BYTES) return
  publish({ kind: 'disk', ...now })
}

const watchDisk = (dir: string) => {
  globalThis.skydockDiskWatch?.()
  globalThis.skydockDiskWatch = every(EVERY_MS, () => lookAtDisk(dir))
}

export { diskSpace, levelOf, lookAtDisk, watchDisk }
