import { mkdir, readFile, stat } from 'node:fs/promises'
import * as path from 'node:path'
import { z } from 'zod'
import { getManifestPath, getOutputDir, isCliModule, mapWithLimit, sortFilesByMtime } from './utils'
import { readExifMap } from './lib/exif'
import { jsonText } from './lib/json'
import { inJob } from './live'
import { changeBoard, MANIFEST_VERSION } from './manifest'
import { computeFileId, originalEntry } from './fileId'
import {
  findMediaFilesAsync,
  mtimeSeconds,
  pathExists,
  statOrNull,
  writeJsonIfChanged
} from './lib/fs'
import { dropFiles } from './boardFiles'
import { groupNewFiles } from './clustering'
import { catchUp } from './catchUp'
import type { ScanResult } from './boardAnswer'
import type { Manifest, ManifestFile } from './types'

const getCaptureEpoch = (tag: string | undefined, onDisk: number) => {
  const read = /^(\d{4}):(\d{2}):(\d{2})\s+(\d{2}:\d{2}:\d{2})/.exec(tag ?? '')
  if (!read) return onDisk
  const epoch = Math.floor(new Date(`${read[1]}-${read[2]}-${read[3]}T${read[4]}`).getTime() / 1000)
  return Number.isFinite(epoch) ? epoch : onDisk
}

type Stamp = { size: number; at: number }

const stampOf = async (where: string) => {
  const stat = await statOrNull(where)
  return stat && { size: stat.size, at: stat.mtimeMs }
}

const sameStamp = <T extends Stamp>(kept: T | undefined, now: Stamp | null) =>
  kept?.size === now?.size && kept?.at === now?.at ? kept : undefined

const shotsKnown = new Map<string, Stamp & { shot: number }>()
const SHOTS_KEPT = 20_000

const shotTimes = async (paths: string[]) => {
  const files = await mapWithLimit(paths, 16, async (where) => {
    const stamp = await stampOf(where)
    return { where, stamp, shot: sameStamp(shotsKnown.get(where), stamp)?.shot }
  })
  const unread = files.flatMap(({ where, shot }) => (shot === undefined ? [where] : []))
  const tags = unread.length > 0 ? await readExifMap(unread) : new Map<string, string>()
  if (shotsKnown.size > SHOTS_KEPT) shotsKnown.clear()
  return new Map(
    files.map(({ where, stamp, shot: known }) => {
      const onDisk = stamp ? mtimeSeconds({ mtimeMs: stamp.at }) : 0
      const shot = known ?? getCaptureEpoch(tags.get(where), onDisk)
      if (stamp && tags.has(where)) shotsKnown.set(where, { ...stamp, shot })
      return [where, shot]
    })
  )
}

const HASH_POOL_SIZE = 4

const knownIdsSchema = jsonText.pipe(
  z.record(
    z.string(),
    z.object({ size: z.number(), at: z.number(), id: z.string(), shot: z.number().optional() })
  )
)

const readIds = async (originalDir: string, paths: string[]) => {
  if (paths.length === 0) return new Map<string, string>()
  return inJob(
    { type: 'scan', label: path.basename(path.dirname(originalDir)), total: paths.length },
    async (reading) =>
      new Map(
        await mapWithLimit(paths, HASH_POOL_SIZE, async (where) => {
          reading.working(path.basename(where))
          const id = await computeFileId(where)
          reading.step()
          return [where, id] as const
        })
      )
  )
}

const scanFiles = async (originalDir: string) => {
  const idsPath = path.join(path.dirname(originalDir), '.ids.json')
  const known = knownIdsSchema.safeParse(await readFile(idsPath, 'utf-8').catch(() => '')).data
  const files = await mapWithLimit(await findMediaFilesAsync(originalDir), 16, async (where) => {
    const { size, mtimeMs: at } = await stat(where)
    return { where, size, at, kept: sameStamp(known?.[where], { size, at }) }
  })
  const missing = (what: 'id' | 'shot') =>
    files.flatMap(({ where, kept }) => (kept?.[what] === undefined ? [where] : []))
  const shots = await shotTimes(missing('shot'))
  const ids = await readIds(originalDir, missing('id'))
  const read = files.map(({ where, size, at, kept }) => ({
    where,
    size,
    at,
    id: kept?.id ?? ids.get(where)!,
    shot: kept?.shot ?? shots.get(where)!
  }))
  const seen = Object.fromEntries(read.map(({ where, ...entry }) => [where, entry]))
  await writeJsonIfChanged(idsPath, seen).catch(() => undefined)
  return sortFilesByMtime(
    read.map(({ where, size, id, shot }) => originalEntry({ path: where, id, mtime: shot, size }))
  )
}

const emptyBoard = (): Manifest => ({
  version: MANIFEST_VERSION,
  createdAt: new Date().toISOString(),
  files: [],
  groups: []
})

const pathsById = (files: ManifestFile[]) => {
  const paths = new Map<string, string[]>()
  for (const { id, path: where } of files) paths.set(id, [...(paths.get(id) ?? []), where])
  return paths
}

const mergeFound = async (board: Manifest, found: ManifestFile[]) => {
  const changes = { added: 0, changed: 0, moved: 0, removed: 0, returned: 0 }
  const originals = board.files.filter((f) => !f.copyOf)
  const byId = new Map(originals.map((f) => [f.id, f]))
  const known = new Set(board.files.map((f) => f.path))
  const onDisk = new Map(found.map((f) => [f.path, f]))
  const diskPaths = pathsById(found)
  const knownPaths = pathsById(originals)
  const claimed = new Set<string>()
  const back = new Set<ManifestFile>()
  const gone = new Set<string>()

  const newlyAt = ({ id, freed }: ManifestFile) => {
    const [only, ...others] = (diskPaths.get(id) ?? []).filter(
      (where) => !known.has(where) && !claimed.has(where)
    )
    const alone = freed || knownPaths.get(id)?.length === 1
    return only && others.length === 0 && alone ? onDisk.get(only) : undefined
  }

  for (const file of originals) {
    const same = onDisk.get(file.path)
    const disk = same ?? newlyAt(file)
    if (disk) {
      claimed.add(disk.path)
      if (file.freed) back.add(file)
      else if (!same) changes.moved++
      else if (disk.id !== file.id) changes.changed++
      const mtime = disk.id === file.id ? file.mtime : disk.mtime
      Object.assign(file, disk, { mtime, freed: undefined })
    } else if (!file.freed && !(await pathExists(file.path))) gone.add(file.id)
  }
  for (const copy of board.files) {
    if (!copy.copyOf) continue
    const original = byId.get(copy.copyOf)
    if (original && !gone.has(original.id)) {
      const { path: where, filename, size, id } = original
      const freed = onDisk.has(where) ? undefined : copy.freed
      Object.assign(copy, { path: where, filename, size, copyOf: id, freed })
    } else if (!copy.freed) gone.add(copy.id)
  }

  dropFiles(board, gone)
  for (const group of board.groups)
    if (group.files.some((f) => back.has(f))) group.freed = undefined
  const added = found.filter((f) => !known.has(f.path) && !claimed.has(f.path))
  board.files.push(...added)
  groupNewFiles(board, added)
  return { ...changes, added: added.length, removed: gone.size, returned: back.size }
}

const scanMedia = async (options?: { outputDir?: string }) => {
  const outputDir = options?.outputDir || getOutputDir()
  const originalDir = path.join(outputDir, 'original_files')
  await mkdir(originalDir, { recursive: true })

  const found = await scanFiles(originalDir)
  const { board, answer } = await changeBoard(
    getManifestPath(outputDir),
    (manifest) => mergeFound(manifest, found),
    emptyBoard
  )
  const { added, changed, moved, removed, returned } = answer
  const unchanged = Object.values(answer).every((count) => count === 0)
  const fileCount = board.files.length
  const groupCount = board.groups.length
  console.log(
    fileCount === 0
      ? '[Scan] Nothing in original_files yet. Copy a camera off, then scan again.'
      : unchanged
        ? `[Scan] No changes. ${fileCount} file(s) in manifest.`
        : `[Scan] +${added} new, -${removed} removed, ~${moved} moved, ${changed} changed, ${returned} back: ${fileCount} file(s) in ${groupCount} group(s).`
  )
  return { added, removed, moved, unchanged, fileCount, groupCount }
}

if (isCliModule('scan')) {
  scanMedia()
    .then(() => catchUp())
    .catch(console.error)
}

export { shotTimes, scanMedia }
export type { ScanResult }
