import * as fs from 'node:fs'
import * as path from 'node:path'
import { getManifestPath, getOutputDir, isCliModule, mapWithLimit, sortFilesByMtime } from './utils'
import { readExifMap } from './lib/exif'
import { job } from './live'
import { MANIFEST_VERSION, readRecordAsync, RECORD_UNREADABLE, saveManifest } from './manifest'
import { computeFileId, originalEntry } from './fileId'
import { outputKeyOf } from './fileStatus'
import {
  findMediaFilesAsync,
  mtimeSeconds,
  pathExists,
  statOrNull,
  writeJsonAtomic
} from './lib/fs'
import { z } from 'zod'
import { groupNewFiles, reclusterGroups } from './clustering'
import { catchUp } from './catchUp'
import { messageOf } from './lib/words'
import type { ScanResult } from './boardAnswer'
import type { Manifest, ManifestFile, ManifestGroup } from './types'

const getCaptureEpoch = (tag: string | undefined, onDisk: number) => {
  const read = /^(\d{4}):(\d{2}):(\d{2})\s+(\d{2}:\d{2}:\d{2})/.exec(tag ?? '')
  if (!read) return onDisk
  const epoch = Math.floor(new Date(`${read[1]}-${read[2]}-${read[3]}T${read[4]}`).getTime() / 1000)
  return Number.isFinite(epoch) ? epoch : onDisk
}

const diskTimes = async (paths: string[]) =>
  new Map(
    await mapWithLimit(paths, 16, async (filepath) => {
      const stat = await statOrNull(filepath)
      return [filepath, stat ? mtimeSeconds(stat) : 0] as const
    })
  )

const shotsKnown = new Map<string, { size: number; at: number; shot: number }>()
const SHOTS_KEPT = 20_000

const shotTimes = async (paths: string[]) => {
  const stamps = await Promise.all(
    paths.map((filepath) =>
      fs.promises.stat(filepath).then(
        (stat) => ({ size: stat.size, at: stat.mtimeMs }),
        () => null
      )
    )
  )
  const found = new Map<string, number>()
  const unread: number[] = []
  paths.forEach((filepath, i) => {
    const kept = shotsKnown.get(filepath)
    const stamp = stamps[i]
    if (kept && stamp && kept.size === stamp.size && kept.at === stamp.at)
      found.set(filepath, kept.shot)
    else unread.push(i)
  })
  if (unread.length > 0) {
    const timeMap = await readExifMap(unread.map((i) => paths[i]!))
    if (shotsKnown.size > SHOTS_KEPT) shotsKnown.clear()
    for (const i of unread) {
      const filepath = paths[i]!
      const stamp = stamps[i]
      const shot = getCaptureEpoch(
        timeMap.get(filepath),
        stamp ? mtimeSeconds({ mtimeMs: stamp.at }) : 0
      )
      found.set(filepath, shot)
      if (stamp && timeMap.has(filepath)) shotsKnown.set(filepath, { ...stamp, shot })
    }
  }
  return new Map(paths.map((filepath) => [filepath, found.get(filepath)!]))
}

const HASH_POOL_SIZE = 4

const knownIdsSchema = z.record(
  z.string(),
  z.object({ size: z.number(), at: z.number(), id: z.string(), shot: z.number().optional() })
)
type KnownIds = z.infer<typeof knownIdsSchema>

const NOTHING_KNOWN: KnownIds = {}

const knownIdsPath = (originalDir: string) => path.join(path.dirname(originalDir), '.ids.json')

const readKnownIds = async (originalDir: string) => {
  try {
    return knownIdsSchema.parse(
      JSON.parse(await fs.promises.readFile(knownIdsPath(originalDir), 'utf8'))
    )
  } catch {
    return NOTHING_KNOWN
  }
}

const scanFiles = async (originalDir: string) => {
  const known = await readKnownIds(originalDir)
  const seen: KnownIds = {}
  const files = await findMediaFilesAsync(originalDir)
  const manifestFiles: ManifestFile[] = new Array(files.length)
  const stats = await Promise.all(files.map((filepath) => fs.promises.stat(filepath)))
  const unchanged = (i: number) => {
    const before = known[files[i] ?? '']
    const stat = stats[i]
    return before && stat && before.size === stat.size && before.at === stat.mtimeMs ? before : null
  }
  const timeMap = await readExifMap(files.filter((_, i) => unchanged(i)?.shot === undefined))
  const toRead = files.filter((_, i) => !unchanged(i)).length
  const reading =
    toRead > 0
      ? job({ type: 'scan', label: path.basename(path.dirname(originalDir)), total: toRead })
      : null
  let next = 0
  const workers = Array.from(
    { length: Math.min(HASH_POOL_SIZE, Math.max(files.length, 1)) },
    async () => {
      while (next < files.length) {
        const i = next
        next++
        const filepath = files[i]
        const stat = stats[i]
        if (!filepath || !stat) continue
        const before = unchanged(i)
        if (!before) reading?.working(path.basename(filepath))
        const id = before ? before.id : await computeFileId(filepath)
        if (!before) reading?.step()
        const shot = before?.shot ?? getCaptureEpoch(timeMap.get(filepath), mtimeSeconds(stat))
        seen[filepath] = { size: stat.size, at: stat.mtimeMs, id, shot }
        manifestFiles[i] = originalEntry({ path: filepath, id, mtime: shot, size: stat.size })
      }
    }
  )
  try {
    await Promise.all(workers)
  } catch (e) {
    reading?.fail(messageOf(e))
    throw e
  }
  reading?.finish()
  try {
    await writeJsonAtomic(knownIdsPath(originalDir), seen)
  } catch {}

  return sortFilesByMtime(manifestFiles)
}

const NOTHING_ELSE = { removed: 0, moved: 0, returned: 0 }

const createFreshManifest = (files: ManifestFile[]) => {
  const manifest: Manifest = {
    version: MANIFEST_VERSION,
    createdAt: new Date().toISOString(),
    files,
    groups: []
  }
  reclusterGroups(manifest)
  return manifest
}

const pathsById = (files: ManifestFile[]) => {
  const paths = new Map<string, string[]>()
  for (const { id, path: where } of files) if (id) paths.set(id, [...(paths.get(id) ?? []), where])
  return paths
}

const mergeManifests = async (existing: Manifest, diskFiles: ManifestFile[]) => {
  const known = new Set(existing.files.map((f) => f.path))
  const onDisk = new Map(diskFiles.map((f) => [f.path, f]))
  const diskPaths = pathsById(diskFiles)
  const knownPaths = pathsById(existing.files)
  const claimed = new Set<string>()
  const returned = new Set<string>()
  const files: ManifestFile[] = []
  let removed = 0
  let moved = 0

  const newlyAt = (f: ManifestFile) => {
    const [only, ...others] = (f.id ? (diskPaths.get(f.id) ?? []) : []).filter(
      (where) => !known.has(where) && !claimed.has(where)
    )
    const alone = f.freed || (f.id && knownPaths.get(f.id)?.length === 1)
    return only && others.length === 0 && alone ? onDisk.get(only) : undefined
  }
  const asOnDisk = ({ freed: _freed, ...f }: ManifestFile, disk: ManifestFile) => ({
    ...f,
    ...disk,
    ...(disk.id === f.id ? { mtime: f.mtime } : {})
  })

  for (const f of existing.files) {
    if (f.copyOf) continue
    const same = onDisk.get(f.path)
    const disk = same ?? newlyAt(f)
    if (disk) {
      claimed.add(disk.path)
      files.push(asOnDisk(f, disk))
      if (f.freed && f.id) returned.add(f.id)
      else if (!same) moved++
    } else if (f.freed || (await pathExists(f.path))) files.push(f)
    else removed++
  }
  for (const copy of existing.files) {
    if (!copy.copyOf) continue
    const original = files.find((f) => !f.copyOf && f.id === copy.copyOf)
    if (!original) {
      removed++
      continue
    }
    const { path: where, filename, size } = original
    const { freed, ...rest } = copy
    files.push({
      ...rest,
      path: where,
      filename,
      size,
      ...(freed && !onDisk.has(where) ? { freed } : {})
    })
  }
  const added = diskFiles.filter((f) => !known.has(f.path) && !claimed.has(f.path))
  const changes = { added: added.length, removed, moved, returned: returned.size }
  if (Object.values(changes).every((count) => count === 0))
    return { manifest: existing, ...changes }

  files.push(...added)
  const kept = new Set(files.map(outputKeyOf))
  const groups = existing.groups.flatMap((group): ManifestGroup[] => {
    const held = group.files.filter((f) => kept.has(outputKeyOf(f)))
    if (held.length === 0) return []
    const { freed, ...rest } = group
    const back = held.some((f) => f.id && returned.has(f.id))
    return [{ ...rest, files: held, ...(freed && !back ? { freed } : {}) }]
  })
  const manifest: Manifest = { ...existing, files, groups }
  groupNewFiles(manifest, added)
  return { manifest, ...changes }
}

const scanMedia = async (options?: { outputDir?: string }) => {
  const outputDir = options?.outputDir || getOutputDir()
  const originalDir = path.join(outputDir, 'original_files')
  const manifestPath = getManifestPath(outputDir)
  await fs.promises.mkdir(originalDir, { recursive: true })

  const diskFiles = await scanFiles(originalDir)
  const { manifest: existing, unreadable } = await readRecordAsync(manifestPath)
  if (unreadable) throw new Error(RECORD_UNREADABLE)

  const { manifest, added, removed, moved, returned } = existing
    ? await mergeManifests(existing, diskFiles)
    : { manifest: createFreshManifest(diskFiles), added: diskFiles.length, ...NOTHING_ELSE }
  const unchanged = [added, removed, moved, returned].every((count) => count === 0)
  if (!existing || !unchanged) await saveManifest(manifestPath, manifest)

  const fileCount = manifest.files.length
  const groupCount = manifest.groups.length
  console.log(
    fileCount === 0
      ? '[Scan] Nothing in original_files yet. Copy a camera off, then scan again.'
      : unchanged
        ? `[Scan] No changes. ${fileCount} file(s) in manifest.`
        : `[Scan] +${added} new, -${removed} removed, ~${moved} moved, ${returned} back: ${fileCount} file(s) in ${groupCount} group(s).`
  )
  return { added, removed, moved, unchanged, fileCount, groupCount }
}

if (isCliModule('scan')) {
  scanMedia()
    .then(() => catchUp())
    .catch(console.error)
}

export { diskTimes, shotTimes, scanMedia }
export type { ScanResult }
