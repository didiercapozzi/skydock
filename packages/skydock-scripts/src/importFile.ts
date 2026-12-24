import { createReadStream } from 'node:fs'
import { mkdir, rename, rm, stat, truncate, utimes } from 'node:fs/promises'
import * as path from 'node:path'
import { pipeline } from 'node:stream/promises'
import type { Readable } from 'node:stream'
import { isDroppable, isRaw360 } from './constants'
import { counted } from './lib/counted'
import { incomingPartial, removeIfEmpty } from './lib/fs'
import { restored } from './bringBack'
import { computeFileId, originalEntry } from './fileId'
import { clockIn } from './insta360Name'
import { flatten360 } from './raw360'
import { stoppable } from './tools'
import { gentleWriter } from './lib/gentle'
import { landingFor } from './copy'
import { dropRow } from './dropJobs'
import { copyBegins } from './lib/quiet'
import { loadManifestAsync, saveManifest } from './manifest'
import { shotTimes } from './scan'
import { copyFiles, moveFiles, shotTimesFor } from './moveFiles'
import { isNamedMontage } from './montageArtifacts'
import type { Manifest, ManifestFile } from './types'
import { isMontage } from './filed'
import { passengerOf } from './workspace'

type ImportDrop = { batch: string; key: string }

type ImportTarget =
  | { kind: 'group'; groupId: string }
  /* a montage that is prepared already: the clip joins it, its copies and its edit stay as they are */
  | { kind: 'montage'; groupId: string }
  | { kind: 'destination'; name: string }
  | { kind: 'sort' }

type ImportResult =
  | { filename: string; outcome: 'added' }
  | { filename: string; outcome: 'moved'; from: string }
  | { filename: string; outcome: 'copied'; stays: string }
  | { filename: string; outcome: 'there' }
  | { filename: string; outcome: 'kept'; reason: string }

const joiningOf = (target: ImportTarget) =>
  target.kind === 'group' || target.kind === 'montage' ? target.groupId : undefined

/* what a montage that is prepared keeps while a clip joins it */
const joinedMontage = (manifest: Manifest, target: ImportTarget) => {
  const groupId = target.kind === 'montage' ? target.groupId : undefined
  const find = () => manifest.groups.find((g) => g.id === groupId)
  const was = find()?.processed
  return {
    keep: () => {
      const group = find()
      if (group) group.processed = was
    }
  }
}

const placeOf = (manifest: Manifest, id: string) => {
  const group = manifest.groups.find((g) => g.files.some((f) => f.id === id))
  if (group) {
    if (isNamedMontage(group)) return passengerOf(group)
    return group.destination ?? (isMontage(group) ? 'a montage' : 'Fresh files')
  }
  return manifest.files.find((f) => f.id === id)?.destination ?? 'Fresh files'
}

const placeExisting = async (
  manifest: Manifest,
  outputDir: string,
  file: ManifestFile,
  target: ImportTarget
): Promise<ImportResult> => {
  const id = file.id!
  const inGroup = manifest.groups.find((g) => g.files.some((f) => f.id === id))
  const holds = (group: { files: { path: string }[] }) =>
    group.files.some((f) => f.path === file.path)
  const joining = manifest.groups.find((g) => g.id === joiningOf(target))
  const there = joiningOf(target)
    ? joining !== undefined && holds(joining)
    : !inGroup &&
      (target.kind === 'sort'
        ? !file.destination
        : target.kind === 'destination' && file.destination === target.name.trim())
  if (there) return { filename: file.filename, outcome: 'there' }
  if (file.freed)
    return { filename: file.filename, outcome: 'kept', reason: 'it lives on the storage only' }
  if (joining && inGroup) {
    const stays = placeOf(manifest, id)
    copyFiles(manifest, new Set([id]), joining.id)
    return { filename: file.filename, outcome: 'copied', stays }
  }
  if (inGroup?.freed)
    return {
      filename: file.filename,
      outcome: 'kept',
      reason: `${placeOf(manifest, id)}’s montage lives on the storage only, so nothing leaves it — drop it on a jump to put it in that jump as well`
    }
  const from = placeOf(manifest, id)
  const to = joining
    ? { targetGroupId: joining.id }
    : { destination: target.kind === 'destination' ? target.name.trim() : null }
  await moveFiles(manifest, new Set([id]), {
    ...to,
    shot: await shotTimesFor(manifest, new Set([id]), to)
  })
  return { filename: file.filename, outcome: 'moved', from }
}

const counting = (drop: ImportDrop | undefined, total: number) => {
  const tell = (part: number, phase?: string) => {
    if (drop && total > 0)
      dropRow(drop.batch, {
        key: drop.key,
        at: 'now',
        part: Math.min(1, part),
        ...(phase ? { phase } : {})
      })
  }
  const bytes = counted((done) => tell(done / total))
  return {
    through: bytes.through,
    begun: () => tell(0),
    id: bytes.id,
    reading: () => tell(1, 'reading')
  }
}

const importFile = async ({
  outputDir,
  filename: asked,
  lastModified,
  body,
  target,
  drop,
  size,
  secondLens,
  signal
}: {
  outputDir: string
  filename: string
  lastModified: number
  body: Readable
  target: ImportTarget
  drop?: ImportDrop
  size?: number
  secondLens?: { startsAt: number }
  signal?: AbortSignal
}): Promise<ImportResult> => {
  const named = path.basename(asked.replace(/\\/g, '/')).trim()
  if (!named || named.startsWith('.') || !isDroppable(named))
    throw new Error(`${asked} is not a video or a photo SkyDock knows.`)
  if (target.kind === 'destination' && !target.name.trim())
    throw new Error('Drop it on a dropzone, a montage or the sorting area.')

  const manifestPath = path.join(outputDir, 'manifest.json')
  const checkTarget = async () => {
    const manifest = await loadManifestAsync(manifestPath)
    if (!manifest) throw new Error('No manifest found. Run a scan first.')
    const joining = joiningOf(target)
    if (joining) {
      const group = manifest.groups.find((g) => g.id === joining)
      if (!group) throw new Error('That jump is no longer there.')
      if (group.freed)
        throw new Error('This montage lives on the storage only — nothing can join it.')
    }
    return manifest
  }
  await checkTarget()

  const stitching = isRaw360(named)
  const filename = stitching ? `${path.parse(named).name}.mp4` : named
  const partial = await incomingPartial(outputDir, named)
  const second = `${partial}.second`
  const flat = `${partial}.mp4`
  const counted = counting(drop, size ?? 0)
  const copyEnds = copyBegins()
  try {
    counted.begun()
    await pipeline(body, counted.through, gentleWriter(partial), { signal })
    counted.reading()
    if (stitching) {
      if (secondLens) {
        await pipeline(
          createReadStream(partial, { start: secondLens.startsAt }),
          gentleWriter(second),
          { signal }
        )
        await truncate(partial, secondLens.startsAt)
      }
      const joining = () =>
        flatten360({
          name: named,
          films: secondLens ? [partial, second] : [partial],
          dest: flat,
          onPercent: (percent) =>
            drop &&
            dropRow(drop.batch, {
              key: drop.key,
              at: 'now',
              part: percent / 100,
              phase: 'stitching'
            })
        })
      await (signal ? stoppable().run(signal, joining) : joining())
      await rename(flat, partial)
    }
    const clock = clockIn(named)
    const when = clock
      ? new Date(clock)
      : new Date(Number.isFinite(lastModified) && lastModified > 0 ? lastModified : Date.now())
    await utimes(partial, when, when)

    const id = stitching ? await computeFileId(partial) : counted.id()
    const manifest = await checkTarget()
    const existing = manifest.files.find((f) => f.id === id)
    if (existing) {
      if (existing.freed) {
        await mkdir(path.dirname(existing.path), { recursive: true })
        await rename(partial, existing.path)
        restored(manifest, id, id, (await stat(existing.path)).size, true, false)
        await saveManifest(manifestPath, manifest)
      }
      await rm(partial, { force: true })
      const joined = joinedMontage(manifest, target)
      const result = await placeExisting(
        manifest,
        outputDir,
        manifest.files.find((f) => f.id === id)!,
        target
      )
      if (result.outcome === 'moved' || result.outcome === 'copied') {
        joined.keep()
        await saveManifest(manifestPath, manifest)
      }
      return result
    }

    const mtime = (await shotTimes([partial])).get(partial) ?? Math.floor(when.getTime() / 1000)
    const dest = await landingFor(outputDir, filename, mtime)
    const { size } = await stat(partial)
    await rename(partial, dest)

    const file: ManifestFile = {
      ...originalEntry({ path: dest, id, mtime, size }),
      ...(target.kind === 'destination' ? { destination: target.name.trim() } : {})
    }
    manifest.files.push(file)
    const group = manifest.groups.find((g) => g.id === joiningOf(target))
    if (group) {
      group.files = [...group.files, { ...file, destination: undefined }].sort(
        (a, b) => a.mtime - b.mtime
      )
      if (target.kind === 'group') group.processed = undefined
    }
    await saveManifest(manifestPath, manifest)
    return { filename: file.filename, outcome: 'added' }
  } finally {
    copyEnds()
    await Promise.all([partial, second, flat].map((left) => rm(left, { force: true })))
    await removeIfEmpty(path.dirname(partial))
  }
}

declare global {
  var skydockIncomingCleared: boolean | undefined
}

const clearStaleIncoming = (outputDir: string) => {
  if (globalThis.skydockIncomingCleared) return
  globalThis.skydockIncomingCleared = true
  void rm(path.join(outputDir, '.incoming'), { recursive: true, force: true })
}

export { clearStaleIncoming, importFile }
export type { ImportTarget }
