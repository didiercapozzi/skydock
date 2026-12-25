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
import { changeBoard, openBoard } from './manifest'
import { shotTimes } from './scan'
import { copyFiles, moveFiles } from './moveFiles'
import { isNamedMontage } from './montageArtifacts'
import type { Manifest, ManifestFile, ManifestGroup } from './types'
import { getManifestPath, sortFilesByMtime } from './utils'
import { isMontage } from './filed'
import { passengerOf } from './workspace'

type ImportDrop = { batch: string; key: string }

type ImportTarget =
  | { kind: 'group'; groupId: string }
  | { kind: 'destination'; name: string }
  | { kind: 'sort' }

type ImportResult =
  | { filename: string; outcome: 'added' }
  | { filename: string; outcome: 'moved'; from: string }
  | { filename: string; outcome: 'copied'; stays: string }
  | { filename: string; outcome: 'there' }
  | { filename: string; outcome: 'kept'; reason: string }

const placeOf = (manifest: Manifest, id: string) => {
  const group = manifest.groups.find((g) => g.files.some((f) => f.id === id))
  if (group) {
    if (isNamedMontage(group)) return passengerOf(group)
    return group.destination ?? (isMontage(group) ? 'a montage' : 'Fresh files')
  }
  return manifest.files.find((f) => f.id === id)?.destination ?? 'Fresh files'
}

const jumpToJoin = (manifest: Manifest, target: ImportTarget) => {
  if (target.kind !== 'group') return undefined
  const jump = manifest.groups.find((g) => g.id === target.groupId)
  if (!jump) throw new Error('That jump is no longer there.')
  if (jump.freed) throw new Error('This montage lives on the storage only — nothing can join it.')
  return jump
}

const placeExisting = async (
  manifest: Manifest,
  file: ManifestFile,
  joining: ManifestGroup | undefined,
  destination: string | undefined
): Promise<ImportResult> => {
  const { id, filename } = file
  const inGroup = manifest.groups.find((g) => g.files.includes(file))
  const there = joining
    ? joining.files.some((f) => f.path === file.path)
    : !inGroup && file.destination === destination
  if (there) return { filename, outcome: 'there' }
  if (file.freed) return { filename, outcome: 'kept', reason: 'it lives on the storage only' }
  const from = placeOf(manifest, id)
  if (joining && inGroup) {
    copyFiles(manifest, new Set([id]), joining.id)
    return { filename, outcome: 'copied', stays: from }
  }
  if (inGroup?.freed)
    return {
      filename,
      outcome: 'kept',
      reason: `${from}’s montage lives on the storage only, so nothing leaves it — drop it on a jump to put it in that jump as well`
    }
  await moveFiles(manifest, new Set([id]), { targetGroupId: joining?.id, destination })
  return { filename, outcome: 'moved', from }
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
  const destination = target.kind === 'destination' ? target.name.trim() : undefined
  if (destination === '') throw new Error('Drop it on a dropzone, a montage or the sorting area.')

  const manifestPath = getManifestPath(outputDir)
  jumpToJoin(await openBoard(manifestPath), target)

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
    const mtime = (await shotTimes([partial])).get(partial)!
    const { size } = await stat(partial)
    const { answer } = await changeBoard(manifestPath, async (board): Promise<ImportResult> => {
      const joining = jumpToJoin(board, target)
      const existing = board.files.find((f) => f.id === id)
      if (existing) {
        if (existing.freed) {
          await mkdir(path.dirname(existing.path), { recursive: true })
          await rename(partial, existing.path)
          restored(board, id, { id, size }, false)
        }
        return placeExisting(board, existing, joining, destination)
      }
      const landing = await landingFor(outputDir, filename, mtime)
      await rename(partial, landing)
      const file = { ...originalEntry({ path: landing, id, mtime, size }), destination }
      board.files.push(file)
      if (joining) joining.files = sortFilesByMtime([...joining.files, file])
      return { filename: file.filename, outcome: 'added' }
    })
    return answer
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
