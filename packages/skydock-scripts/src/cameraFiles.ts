import { access, constants, readdir, realpath } from 'node:fs/promises'
import * as path from 'node:path'
import { listBin } from './bin'
import type { CameraFile } from './cameraEntry'
import { cameraCopying, camerasSeenThroughKde, keyOfMount, seenOnCamera } from './cameraMemory'
import { cameraName, mountedCameras, overMtp } from './cameraMounts'
import { alreadyAnywhere, copiesIndex, folderIndex, freedOnItsDay, givenBack } from './copy'
import { computeFileId } from './fileId'
import { findMediaFilesAsync, isUnder, moveFile, mtimeSeconds, statOrNull } from './lib/fs'
import { messageOf } from './lib/words'
import { inJob } from './live'
import type { job } from './live'
import { loadManifestAsync } from './manifest'
import { isNamedMontage } from './montageArtifacts'
import type { Manifest, ManifestFile, ManifestGroup } from './types'
import { getManifestPath, getTrashDir, isVideoFile, mapWithLimit } from './utils'

const sentWithMontage = (
  file: ManifestFile,
  { originals = [], photoFiles = [], photos, rushes }: NonNullable<ManifestGroup['uploaded']>
) => {
  const named = (sent: { localPath: string }[], name: string) =>
    sent.some(({ localPath }) => path.basename(localPath) === name)
  if (isVideoFile(file.path)) return Boolean(rushes) || named(originals, file.filename)
  const made = file.processed
  if (made?.source.id !== file.id) return false
  return Boolean(photos) || named(photoFiles, path.basename(made.path))
}

const onStorage = (file: ManifestFile, group: ManifestGroup | undefined) => {
  if (file.freed || group?.freed) return true
  if (group?.uploaded && isNamedMontage(group)) return sentWithMontage(file, group.uploaded)
  const made = file.processed
  return made?.source.id === file.id && file.uploaded?.localPath === made.path
}

const boardOf = ({ files, groups }: Pick<Manifest, 'files' | 'groups'>) => {
  const jumps = new Map(groups.flatMap((group) => group.files.map((f) => [f.id, group] as const)))
  const entries = files.map((file) => ({ file, group: jumps.get(file.id) }))
  const byPath = new Map<string, typeof entries>()
  for (const entry of entries) {
    const held = byPath.get(entry.file.path) ?? []
    held.push(entry)
    byPath.set(entry.file.path, held)
  }
  return { files, byPath, inFolder: folderIndex(files) }
}

const boardIn = async (outputDir: string) =>
  boardOf((await loadManifestAsync(getManifestPath(outputDir))) ?? { files: [], groups: [] })

const binnedCopies = async (trashDir: string) =>
  (await listBin(trashDir))
    .filter((batch) => batch.from === 'fresh')
    .flatMap((batch) => batch.files)

const known = new Map<string, Promise<string | null>>()
const contentOf = async (file: string) => {
  const stat = await statOrNull(file)
  if (!stat) return null
  const key = `${file}\0${stat.size}\0${stat.mtimeMs}`
  const found =
    known.get(key) ??
    computeFileId(file).catch(() => {
      known.delete(key)
      return null
    })
  known.set(key, found)
  return found
}

const binnedBy =
  (bin: Awaited<ReturnType<typeof binnedCopies>>, read: (file: string) => Promise<string | null>) =>
  async (file: string, size: number) => {
    const alike = bin.filter((f) => f.size === size)
    if (alike.length === 0) return false
    const camera = await read(file)
    if (!camera) return false
    for (const f of alike) if ((await read(f.path)) === camera) return true
    return false
  }

const standingOf = (
  board: ReturnType<typeof boardOf>,
  original: string | null,
  given: (files: ManifestFile[]) => boolean
) => {
  if (!original) return given(board.files) ? ('stored' as const) : ('missing' as const)
  return (board.byPath.get(original) ?? []).some(({ file: f, group }) => onStorage(f, group))
    ? ('stored' as const)
    : ('copied' as const)
}

const dcimOf = (mount: string) => path.join(mount, 'DCIM')

const LISTING_PARALLEL = 16
const DELETING_PARALLEL = 4
const CHUNK = 50

const openCard = async (mount: string, outputDir: string, trashDir: string) => {
  const found = await mapWithLimit(
    await findMediaFilesAsync(dcimOf(mount)),
    LISTING_PARALLEL,
    async (file) => ({ file, stat: await statOrNull(file) })
  )
  const newestFirst = found
    .flatMap(({ file, stat }) => (stat ? [{ file, stat }] : []))
    .sort((a, b) => mtimeSeconds(b.stat) - mtimeSeconds(a.stat))
  const board = await boardIn(outputDir)
  const binned = binnedBy(await binnedCopies(trashDir), contentOf)
  const index = await copiesIndex(outputDir)
  const read = async ({ file, stat }: (typeof newestFirst)[number]) => {
    const original = await alreadyAnywhere(file, stat, index)
    const freed =
      !original && (await freedOnItsDay(board.inFolder, board.files, file, stat, outputDir))
    const state = standingOf(board, original, () => freed)
    return {
      path: file,
      name: path.relative(dcimOf(mount), file),
      size: stat.size,
      mtime: mtimeSeconds(stat),
      state: state === 'missing' && (await binned(file, stat.size)) ? ('binned' as const) : state
    }
  }
  return Array.from({ length: Math.ceil(newestFirst.length / CHUNK) }, (_, at) => {
    const chunk = newestFirst.slice(at * CHUNK, (at + 1) * CHUNK)
    return () => mapWithLimit(chunk, LISTING_PARALLEL, read)
  })
}

type Reading = {
  files: CameraFile[]
  done: boolean
  signature: string
  first: Promise<void>
  whole: Promise<void>
}

const reading = new Map<string, Reading>()

const foldersIn = async (dir: string) =>
  (await readdir(dir, { withFileTypes: true }).catch(() => []))
    .filter((entry) => entry.isDirectory())
    .map((entry) => path.join(dir, entry.name))

const signatureOf = async (mount: string, outputDir: string, trashDir: string) => {
  const dcim = dcimOf(mount)
  const originals = path.join(outputDir, 'original_files')
  const watched = [
    getManifestPath(outputDir),
    trashDir,
    dcim,
    ...(await foldersIn(dcim)),
    ...(await foldersIn(originals))
  ]
  return (await mapWithLimit(watched, LISTING_PARALLEL, statOrNull))
    .map((stat) => (stat ? `${stat.mtimeMs}:${stat.size}` : '-'))
    .join('|')
}

const startReading = (mount: string, outputDir: string, trashDir: string, signature: string) => {
  const files: CameraFile[] = []
  const chunks = openCard(mount, outputDir, trashDir)
  const read = async (from: number, to?: number) => {
    for (const chunk of (await chunks).slice(from, to)) files.push(...(await chunk()))
  }
  const first = read(0, 1)
  const whole = first.then(() => read(1))
  const held: Reading = { files, done: false, signature, first, whole }
  reading.set(mount, held)
  whole.then(
    () => {
      held.done = true
    },
    () => {
      if (reading.get(mount) === held) reading.delete(mount)
    }
  )
  return held
}

const listCard = async (mount: string, outputDir: string, trashDir: string, whole: boolean) => {
  const key = await keyOfMount(mount)
  const signature = await signatureOf(mount, outputDir, trashDir)
  const held = reading.get(mount)
  const good = held && (held.signature === signature || (!whole && !held.done))
  const going = good ? held : startReading(mount, outputDir, trashDir, signature)
  await (whole ? going.whole : going.first)
  return {
    camera: cameraName(mount),
    mount,
    key,
    over: overMtp(mount) ? ('mtp' as const) : ('drive' as const),
    deletable: true,
    looking: !going.done,
    files: going.files.slice()
  }
}

const listCamera = (mount: string, outputDir: string, trashDir: string) =>
  listCard(mount, outputDir, trashDir, true)

const listCameraThroughKde = async (camera: string, outputDir: string) => {
  const seen = seenOnCamera(camera)
  const board = await boardIn(outputDir)
  const listed: CameraFile[] = await mapWithLimit(seen.clips, LISTING_PARALLEL, async (clip) => {
    const stat =
      typeof clip.mtime !== 'number' && clip.original ? await statOrNull(clip.original) : null
    return {
      path: clip.url,
      name: clip.url.slice(`${camera}/DCIM/`.length),
      size: clip.size,
      mtime: clip.mtime ?? (stat ? mtimeSeconds(stat) : 0),
      state: standingOf(board, clip.original, (files) => givenBack(files, clip.name, clip.size))
    }
  })
  return {
    camera: cameraName(camera),
    mount: camera,
    key: await keyOfMount(camera),
    over: 'mtp' as const,
    deletable: false,
    looking: !seen.done,
    files: listed.sort((a, b) => b.mtime - a.mtime)
  }
}

const listAll =
  (whole: boolean) =>
  async (outputDir: string, mounts?: string[], trashDir = getTrashDir()) => {
    const mounted = mounts ?? (await mountedCameras())
    for (const mount of reading.keys()) if (!mounted.includes(mount)) reading.delete(mount)
    return Promise.all([
      ...mounted.map((mount) => listCard(mount, outputDir, trashDir, whole)),
      ...camerasSeenThroughKde().map((camera) => listCameraThroughKde(camera, outputDir))
    ])
  }

const listCameras = listAll(true)
const lookAtCameras = listAll(false)

const canWriteIn = (dir: string) =>
  access(dir, constants.W_OK).then(
    () => true,
    () => false
  )

const deleteNow = async ({
  paths,
  manifest,
  deleting,
  trashDir = getTrashDir(),
  mounts,
  writable = canWriteIn
}: {
  paths: string[]
  manifest: Manifest
  deleting: ReturnType<typeof job>
  trashDir?: string
  mounts?: string[]
  writable?: (dir: string) => Promise<boolean>
}) => {
  if (paths.length === 0) throw new Error('Select at least one file on the camera.')
  if (cameraCopying())
    throw new Error('A camera is being copied — wait for it to finish, then delete.')
  const cards = await mapWithLimit(
    mounts ?? (await mountedCameras()),
    LISTING_PARALLEL,
    async (mount) => ({ mount, dcim: await realpath(dcimOf(mount)).catch(() => null) })
  )
  const asked = await mapWithLimit(paths, LISTING_PARALLEL, async (file) => {
    const real = await realpath(file).catch(() => null)
    const card = cards.find(({ dcim }) => real !== null && dcim !== null && isUnder(real, dcim))
    return {
      file,
      name: path.basename(file),
      size: (await statOrNull(file))?.size ?? 0,
      mount: card?.mount
    }
  })
  const strangers = asked.filter(({ mount }) => mount === undefined).map(({ name }) => name)
  if (strangers.length > 0)
    throw new Error(
      `Nothing was deleted: ${strangers.join(', ')} ${strangers.length === 1 ? 'is' : 'are'} not on a camera plugged in now.`
    )
  const folders = [...new Set(paths.map((file) => path.dirname(file)))]
  if ((await Promise.all(folders.map(writable))).includes(false))
    throw new Error(
      `Nothing was deleted: the camera is mounted read-only here, so nothing can be taken off it from this app. Delete on the camera itself, or run SkyDock where the card can be written to.`
    )

  const onBoard = new Set(manifest.files.map((f) => f.copyOf ?? f.id))
  const binned = binnedBy(await binnedCopies(trashDir), (file) =>
    computeFileId(file).catch(() => null)
  )
  const stamp = new Date().toISOString().replace(/[:.]/g, '-')
  let queue: Promise<unknown> = Promise.resolve()
  const afterTheOthers = <T>(work: () => Promise<T>) => {
    const run = queue.then(work, work)
    queue = run.catch(() => undefined)
    return run
  }
  const handle = async ({ file, name, size, mount = '' }: (typeof asked)[number]) => {
    const bin = path.join(trashDir, `camera-${cameraName(mount)}-${stamp}`)
    const half = (phase: 'checking' | 'moving', bytes: number) =>
      deleting.row({
        key: file,
        at: 'now',
        phase,
        part: (phase === 'moving' ? 0.5 : 0) + (size > 0 ? bytes / size : 0) / 2
      })
    const refused = (why: string) => {
      deleting.row({ key: file, at: 'failed', phase: 'failed', part: undefined, note: why })
      return { file, size, bin: null, why }
    }
    try {
      const id = await computeFileId(file, (read) => half('checking', read))
      if (!onBoard.has(id) && !(await binned(file, size)))
        return refused(`${name} is neither on the board nor in the bin — copy it and scan first`)
      deleting.row({ key: file, at: 'now', phase: 'checked', part: 0.5 })
      await afterTheOthers(() => {
        half('moving', 0)
        return moveFile(file, path.join(bin, path.relative(mount, file)), (moved) =>
          half('moving', moved)
        )
      })
      deleting.row({ key: file, at: 'done', phase: 'done', part: undefined })
      deleting.step()
      return { file, size, bin, why: null }
    } catch (e) {
      return refused(`${name}: ${messageOf(e)}`)
    }
  }
  deleting.rows(asked.map(({ file, name, size }) => ({ key: file, name, size })))
  const outcomes = await mapWithLimit(asked, DELETING_PARALLEL, handle)
  const went = outcomes.filter(({ bin }) => bin !== null)
  const stayed = outcomes.flatMap(({ file, why }) => (why === null ? [] : [{ file, why }]))
  if (went.length === 0)
    throw new Error(`Nothing was deleted: ${stayed.map(({ why }) => why).join('; ')}.`)
  return {
    count: went.length,
    bytes: went.reduce((n, { size }) => n + size, 0),
    bins: [...new Set(went.flatMap(({ bin }) => bin ?? []))],
    stayed
  }
}

const deleteFromCameras = async ({
  outputDir,
  ...options
}: Omit<Parameters<typeof deleteNow>[0], 'deleting'> & { outputDir?: string }) => {
  const { mounts, paths } = options
  return inJob(
    {
      type: 'camera-delete',
      label: cameraName(mounts?.[0] ?? paths[0]?.split('/DCIM/')[0] ?? ''),
      total: paths.length,
      ...(outputDir && paths.length > 0 ? { record: { kind: 'delete' as const, outputDir } } : {})
    },
    (deleting) => deleteNow({ ...options, deleting }).finally(() => reading.clear())
  )
}

export { deleteFromCameras, listCamera, listCameraThroughKde, listCameras, lookAtCameras }
