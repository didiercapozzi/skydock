import { readdir, readFile, realpath } from 'node:fs/promises'
import * as path from 'node:path'
import { setTimeout as after } from 'node:timers/promises'
import { isKioCamera, kioCameraName } from './kioCamera'
import { isUnder, pathExists } from './lib/fs'
import { mapWithLimit } from './utils'

const MAC_ROOTS = ['/Volumes']
const LINUX_ROOTS = ['/mnt/osmo', '/media', '/run/media']
const CAMERA_ON_GVFS = /^(mtp|gphoto2):/i
const DRIVE_WAIT_MS = 1500
const DRIVE_SILENT_MS = 5 * 60_000
const PARALLEL = 16

const gvfsRoot = () => {
  const uid = process.getuid?.()
  const runtime =
    process.env.XDG_RUNTIME_DIR?.trim() || (uid === undefined ? '' : `/run/user/${uid}`)
  return runtime ? path.join(runtime, 'gvfs') : null
}

const silentDrives = new Map<string, number>()

const windowsDrives = async (
  probe: (drive: string) => Promise<boolean> = pathExists,
  waitMs = DRIVE_WAIT_MS
) => {
  const now = Date.now()
  const asked = Array.from(
    { length: 26 },
    (_, i) => `${String.fromCharCode(65 + i)}:${path.sep}`
  ).filter((drive) => (silentDrives.get(drive) ?? 0) <= now)
  const present = await Promise.all(
    asked.map(async (drive) => {
      const answer = await Promise.race([
        probe(drive).catch(() => false),
        after(waitMs, null, { ref: false })
      ])
      if (answer === null) silentDrives.set(drive, now + DRIVE_SILENT_MS)
      return answer === true
    })
  )
  return asked.filter((_, i) => present[i])
}

const cameraRoots = async () => {
  const told = process.env.SKYDOCK_CAMERA_ROOTS
  if (told !== undefined)
    return told
      .split(path.delimiter)
      .map((root) => root.trim())
      .filter(Boolean)
  if (process.platform === 'win32') return windowsDrives()
  if (process.platform === 'darwin') return MAC_ROOTS
  if (process.platform !== 'linux') return []
  const gvfs = gvfsRoot()
  return gvfs ? [...LINUX_ROOTS, gvfs] : LINUX_ROOTS
}

const unescapeMount = (field: string) =>
  field.replace(/\\([0-7]{3})/g, (_, octal: string) =>
    String.fromCharCode(Number.parseInt(octal, 8))
  )

const mountsIn = async (mountinfo = '/proc/self/mountinfo') => {
  const text = await readFile(mountinfo, 'utf-8').catch(() => '')
  return text.split('\n').flatMap((line) => {
    const [before, after] = line.split(' - ')
    const point = before?.split(' ')[4]
    return point ? [{ point: unescapeMount(point), source: after?.split(' ')[1] ?? '' }] : []
  })
}

const foldersUnder = async (roots: string[]) => {
  const gvfs = gvfsRoot()
  const found = await Promise.all(
    roots.map(async (root) => {
      const entries = await readdir(root, { withFileTypes: true }).catch(() => [])
      const shared = gvfs !== null && path.resolve(root) === path.resolve(gvfs)
      return entries
        .filter((entry) =>
          shared ? CAMERA_ON_GVFS.test(entry.name) : entry.isDirectory() || entry.isSymbolicLink()
        )
        .map((entry) => path.join(root, entry.name))
    })
  )
  return found.flat()
}

const camerasAt = async (point: string) => {
  if (await pathExists(path.join(point, 'DCIM'))) return [point]
  const stores = await foldersUnder([point])
  const holding = await mapWithLimit(stores, PARALLEL, (store) =>
    pathExists(path.join(store, 'DCIM'))
  )
  return stores.filter((_, i) => holding[i])
}

const drivesUnder = async (roots: string[], mountinfo?: string) => {
  if (process.platform === 'win32') return roots
  if (process.platform === 'darwin') return foldersUnder(roots)
  const points = (await mountsIn(mountinfo)).map(({ point }) => point)
  return [
    ...points.filter((point) => roots.some((root) => isUnder(point, root))),
    ...(await foldersUnder(roots.filter((root) => points.includes(root))))
  ]
}

const mountedCameras = async (mountinfo?: string) => {
  const roots = (await cameraRoots()).map((root) => path.resolve(root))
  const drives = roots.length > 0 ? await drivesUnder(roots, mountinfo) : []
  return [...new Set((await mapWithLimit(drives, PARALLEL, camerasAt)).flat())]
}

const overMtp = (mount: string) => {
  const gvfs = gvfsRoot()
  return isKioCamera(mount) || (gvfs !== null && isUnder(mount, gvfs))
}

const cameraName = (mount: string) =>
  isKioCamera(mount) ? kioCameraName(mount) : path.basename(mount) || mount.replace(/[\\/]+$/, '')

const mountOf = async (mount: string, mountinfo?: string) =>
  (await mountsIn(mountinfo))
    .filter(
      ({ point, source }) =>
        source && (path.resolve(mount) === path.resolve(point) || isUnder(mount, point))
    )
    .sort((a, b) => a.point.length - b.point.length)
    .at(-1) ?? null

const diskIdOf = async (device: string) => {
  const folder = process.env.SKYDOCK_DISK_IDS ?? '/dev/disk/by-uuid'
  const disk = await realpath(device).catch(() => device)
  for (const id of await readdir(folder).catch(() => []))
    if ((await realpath(path.join(folder, id)).catch(() => null)) === disk) return id
  return null
}

const cameraKey = async (mount: string, mountinfo?: string) => {
  const device = isKioCamera(mount) ? undefined : (await mountOf(mount, mountinfo))?.source
  const id = device && (await diskIdOf(device))
  return id ? `id:${id}` : `name:${cameraName(mount)}`
}

const isOnCamera = async (file: string, mounts?: string[]) => {
  const real = await realpath(file).catch(() => null)
  if (real === null) return false
  for (const mount of mounts ?? (await mountedCameras())) {
    const dcim = await realpath(path.join(mount, 'DCIM')).catch(() => null)
    if (dcim !== null && isUnder(real, dcim)) return true
  }
  return false
}

export {
  cameraKey,
  cameraName,
  cameraRoots,
  isOnCamera,
  mountedCameras,
  mountOf,
  overMtp,
  windowsDrives
}
