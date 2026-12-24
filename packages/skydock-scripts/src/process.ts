import { createReadStream, createWriteStream } from 'node:fs'
import { mkdir, mkdtemp, readdir, rm, stat, utimes, writeFile } from 'node:fs/promises'
import * as os from 'node:os'
import * as path from 'node:path'
import * as streams from 'node:stream/promises'
import { editsOf } from './boardChange'
import { idsInJumps } from './boardFiles'
import { startOfFiles } from './clustering'
import { DEFAULT_FPS } from './filmEditShape'
import type { EditClip } from './filmEditShape'
import { counted } from './lib/counted'
import { mediaSeconds } from './lib/media'
import { pathExists } from './lib/fs'
import { changeBoard, loadManifestAsync, pairStamp } from './manifest'
import { isWholeFrame, orientationAfter, pictureFilter } from './frameCrop'
import { cropProxy, DRI_DEVICE, proxyEncoder, videoShape } from './proxy'
import { reframeCommands, reframed } from './reframeFilter'
import type { ProxyEncoder } from './proxy'
import { following, job, publish } from './live'
import { keepEdit } from './projectHistory'
import { lastComplaint, run, runWatched, stoppable } from './tools'
import type { Manifest, ManifestFile, ManifestGroup } from './types'
import {
  exiftoolPath,
  ffmpegPath,
  getManifestPath,
  getOutputDir,
  hasCommand,
  isVideoFile,
  mapWithLimit,
  parseDayEpoch
} from './utils'
import {
  buildFsTime,
  buildGroupBaseName,
  buildPassengerFolder,
  formatGroupDay,
  hasCompletePassenger,
  isMontage,
  makeFileName,
  MONTAGES_FOLDER,
  toFileStem
} from './workspace'
import { nowSeconds } from './lib/clock'
import { idsOf, messageOf } from './lib/words'

type ProcessOptions = {
  manifestPath?: string
  outputDir?: string
  groupIds?: string[]
  destination?: string
  fileIds?: string[]
}

const exif = async (args: string[]) => {
  const ran = await run(await exiftoolPath(), args)
  if (!ran.ok) throw new Error(lastComplaint(ran.stderr))
  return ran.stdout
}

const shownShape = async (src: string) => {
  const shape = await videoShape(src)
  return shape && (shape.turned ? { width: shape.height, height: shape.width } : shape)
}

const ORIGIN_TAG = 'skydock:from='

const turnPhoto = async (dest: string, rotation: 90 | 180 | 270) => {
  const current = Number.parseInt((await exif(['-n', '-s3', '-Orientation', dest])).trim(), 10)
  const next = orientationAfter(Number.isFinite(current) ? current : 1, rotation)
  await exif(['-n', '-overwrite_original', '-q', `-Orientation=${next}`, dest])
}

const DELIVERY_ARGS: Record<ProxyEncoder, string[]> = {
  nvenc: ['-c:v', 'h264_nvenc', '-preset', 'p6', '-rc', 'vbr', '-cq', '20', '-b:v', '0'],
  vaapi: ['-c:v', 'h264_vaapi', '-qp', '20'],
  cpu: ['-c:v', 'libx264', '-crf', '18', '-preset', 'medium', '-pix_fmt', 'yuv420p']
}

const isTrimmed = (file: { cropStart?: number | null; cropEnd?: number | null }) =>
  file.cropStart != null || file.cropEnd != null

const timeArgs = (cropStart?: number | null, cropEnd?: number | null) => [
  ...(cropStart != null ? ['-ss', String(cropStart)] : []),
  ...(cropEnd != null ? ['-t', (cropEnd - (cropStart ?? 0)).toFixed(6)] : [])
]

type OnPercent = (percent: number) => void

const trimSeconds = (cropStart?: number | null, cropEnd?: number | null) =>
  cropEnd != null ? cropEnd - (cropStart ?? 0) : null

const runFfmpeg = async (args: string[], onPercent?: OnPercent, seconds?: number | null) => {
  const ran = await runWatched(await ffmpegPath(), args, onPercent, seconds)
  return ran.ok ? { ok: true as const } : { ok: false as const, reason: lastComplaint(ran.stderr) }
}

const trimVideo = async (
  src: string,
  dest: string,
  cropStart: number | null | undefined,
  cropEnd: number | null | undefined,
  onPercent?: OnPercent
) => {
  if (!(await hasCommand('ffmpeg'))) return false
  const ran = await runFfmpeg(
    [
      '-y',
      ...timeArgs(cropStart, cropEnd),
      '-i',
      src,
      '-c',
      'copy',
      '-avoid_negative_ts',
      'make_zero',
      dest
    ],
    onPercent,
    trimSeconds(cropStart, cropEnd)
  )
  return ran.ok
}

const copyWhole = async (src: string, dest: string, onPercent?: OnPercent) => {
  const total = onPercent ? (await stat(src)).size : 0
  const bytes = counted(
    total > 0 ? (done) => onPercent?.(Math.min(99, Math.floor((done / total) * 100))) : undefined,
    false
  )
  await streams.pipeline(createReadStream(src), bytes.through, createWriteStream(dest), {
    signal: stoppable().getStore()
  })
}

const recodeVideo = async (
  src: string,
  dest: string,
  filter: string,
  cropStart?: number | null,
  cropEnd?: number | null,
  onPercent?: OnPercent,
  crf?: number
) => {
  if (!(await hasCommand('ffmpeg')))
    return { ok: false as const, reason: 'ffmpeg is not installed' }
  const encode = (pick: ProxyEncoder) => {
    const decode =
      pick === 'nvenc'
        ? ['-hwaccel', 'cuda']
        : pick === 'vaapi'
          ? ['-vaapi_device', DRI_DEVICE(), '-hwaccel', 'vaapi']
          : []
    const chain = pick === 'vaapi' ? `${filter},format=nv12,hwupload` : filter
    return runFfmpeg(
      [
        '-y',
        ...decode,
        ...timeArgs(cropStart, cropEnd),
        '-i',
        src,
        '-vf',
        chain,
        ...(crf !== undefined
          ? ['-c:v', 'libx264', '-crf', String(crf), '-preset', 'medium', '-pix_fmt', 'yuv420p']
          : DELIVERY_ARGS[pick]),
        '-c:a',
        'copy',
        dest
      ],
      onPercent,
      trimSeconds(cropStart, cropEnd)
    )
  }
  const pick = crf !== undefined ? 'cpu' : await proxyEncoder()
  const first = await encode(pick)
  if (first.ok || pick === 'cpu') return first
  const again = await encode('cpu')
  if (again.ok) {
    console.warn(
      `[Process] ${path.basename(src)}: the graphics card could not (${first.reason}) — done on the processor`
    )
    return again
  }
  return { ok: false as const, reason: `${first.reason}; on the processor: ${again.reason}` }
}

/* The copy's dates are made those of its name and what it came from is written into it, in one pass: a
   video is rewritten whole each time exiftool writes it, so a second pass is minutes more on a big
   one, and said nowhere, with every bar already full. */
const stampCopy = async (dest: string, from: string | undefined) => {
  try {
    await exif([
      '-P',
      '-overwrite_original',
      '-m',
      '-q',
      '-CreateDate<FileModifyDate',
      '-MediaCreateDate<FileModifyDate',
      '-TrackCreateDate<FileModifyDate',
      '-MediaModifyDate<FileModifyDate',
      '-TrackModifyDate<FileModifyDate',
      '-ModifyDate<FileModifyDate',
      '-DateTimeOriginal<FileModifyDate',
      '-CreationDate<FileModifyDate',
      ...(from ? [`-Comment=${ORIGIN_TAG}${from}`] : []),
      dest
    ])
  } catch (e) {
    throw new Error(
      `EXIF failed for ${path.basename(path.dirname(dest))}: ${messageOf(e)} — install exiftool`
    )
  }
}

const pruneTo = async (folder: string, kept: Set<string>) => {
  for (const entry of await readdir(folder).catch(() => [] as string[])) {
    if (kept.has(entry)) continue
    await rm(path.join(folder, entry), { recursive: true, force: true })
  }
}

const pruneStaleMedia = async (dir: string, kept: Set<string>) => {
  for (const media of ['videos', 'photos']) await pruneTo(path.join(dir, media), kept)
}

const getDestinationDir = (outputDir: string, destination: string) =>
  path.join(outputDir, 'processed', destination.replace(/[/\\]+/g, '_').trim() || 'destination')

const isFlatGroup = (group: ManifestGroup) => !isMontage(group) && !!group.destination

const getGroupProcessedDir = (outputDir: string, group: ManifestGroup) => {
  const dayEpoch = parseDayEpoch(group.day) ?? startOfFiles(group.files)
  const baseName = buildGroupBaseName(group.passenger, group.label, dayEpoch)
  if (isFlatGroup(group)) {
    return { dir: getDestinationDir(outputDir, group.destination!), baseName, dayEpoch, flat: true }
  }
  const parent = isMontage(group)
    ? getDestinationDir(outputDir, MONTAGES_FOLDER)
    : group.destination
      ? getDestinationDir(outputDir, group.destination)
      : path.join(outputDir, 'processed')
  const folder = hasCompletePassenger(group.passenger)
    ? buildPassengerFolder(group.passenger, baseName)
    : baseName
  return { dir: path.join(parent, folder), baseName, dayEpoch, flat: false }
}

/* The small copy a film is edited on, cut from a clip's proxy to what the board did to the clip: trimmed,
   framed and turned, so that it plays the way the clip is in the montage, only lighter. */
const writeCutProxy = async (file: ManifestFile, target: string) => {
  if (!isVideoFile(file.path) || !file.proxy || !(await pathExists(file.proxy))) return null
  if (!isWholeFrame(file.frame) || file.rotation) {
    const shape = await shownShape(file.proxy)
    if (!shape) return null
    const filter = pictureFilter({ frame: file.frame, rotation: file.rotation, ...shape })
    if (!filter) return null
    return (await recodeVideo(file.proxy, target, filter, file.cropStart, file.cropEnd)).ok
      ? target
      : null
  }
  if (!isTrimmed(file)) return null
  return (await cropProxy(file.proxy, target, file.cropStart, file.cropEnd)) ? target : null
}

const FLAT_SIZE = { width: 1920, height: 1080 }

const REFRAMED_CRF = 14

const reframeVideo = async (file: ManifestFile, dest: string, onPercent?: OnPercent) => {
  const length = await mediaSeconds(file.path)
  if (length === null || length <= 0) throw new Error(`Cannot read the length of ${file.filename}`)
  const clip: EditClip = {
    id: 'file',
    name: file.filename,
    start: file.cropStart ?? 0,
    end: file.cropEnd ?? length,
    sound: true,
    reframe: file.reframe!,
    ...(file.follow ? { follow: file.follow } : {})
  }
  const scratch = await mkdtemp(path.join(os.tmpdir(), 'skydock-reframe-'))
  try {
    const commands = path.join(scratch, 'camera.cmd')
    await writeFile(commands, reframeCommands(clip, { fps: DEFAULT_FPS, ...FLAT_SIZE }))
    const filter = [
      ...reframed(clip, commands, FLAT_SIZE.width, FLAT_SIZE.height),
      `fps=${DEFAULT_FPS}`
    ].join(',')
    const made = await recodeVideo(
      file.path,
      dest,
      filter,
      file.cropStart,
      file.cropEnd,
      onPercent,
      REFRAMED_CRF
    )
    if (!made.ok) throw new Error(`ffmpeg could not reframe ${file.filename}: ${made.reason}`)
  } finally {
    await rm(scratch, { recursive: true, force: true })
  }
}

const copyMedia = async (file: ManifestFile, dest: string, time: Date, onPercent?: OnPercent) => {
  const video = isVideoFile(file.path)
  if (video && file.reframe) {
    await reframeVideo(file, dest, onPercent)
    await utimes(dest, time, time)
    await stampCopy(dest, file.copyOf ?? file.id)
    return
  }
  const trimmed = isTrimmed(file)
  const reshaped = video && (!isWholeFrame(file.frame) || Boolean(file.rotation))
  const shape = reshaped ? await shownShape(file.path) : null
  if (reshaped && !shape)
    throw new Error(`Cannot read the size of ${file.filename}: install ffprobe to crop or turn it`)
  const filter = shape && pictureFilter({ frame: file.frame, rotation: file.rotation, ...shape })
  if (filter) {
    const made = await recodeVideo(file.path, dest, filter, file.cropStart, file.cropEnd, onPercent)
    if (!made.ok) throw new Error(`ffmpeg could not crop or turn ${file.filename}: ${made.reason}`)
  } else if (video && trimmed) {
    if (!(await trimVideo(file.path, dest, file.cropStart, file.cropEnd, onPercent))) {
      throw new Error(
        `ffmpeg crop failed for ${file.filename} ${file.cropStart}→${file.cropEnd}: install ffmpeg or check range`
      )
    }
  } else {
    await copyWhole(file.path, dest, onPercent)
    if (!video && file.rotation) await turnPhoto(dest, file.rotation)
  }
  await utimes(dest, time, time)
  await stampCopy(dest, file.copyOf ?? file.id)
}

class ProcessingCancelled extends Error {
  constructor() {
    super('Processing was cancelled. What was not finished is left to process again.')
  }
}

const isStopped = () => stoppable().getStore()?.aborted === true

const writeOne = async (
  file: ManifestFile,
  dest: string,
  time: Date,
  preparing: ReturnType<typeof job>
) => {
  const live = following('process', file.id)
  preparing.row({ key: file.id, at: 'now', part: 0 })
  try {
    await copyMedia(file, dest, time, (percent) => {
      live.at(percent)
      preparing.row({ key: file.id, at: 'now', part: percent / 100 })
    })
    live.done(true)
    preparing.row({ key: file.id, at: 'done' })
    preparing.step()
  } catch (e) {
    live.done(false)
    preparing.row({ key: file.id, at: 'failed', note: messageOf(e) })
    if (isStopped()) await rm(dest, { force: true })
    throw e
  }
}

type Place = {
  dir: string
  folderOf: (file: ManifestFile) => string
  stemOf: (file: ManifestFile) => string
  dayOf: (file: ManifestFile) => number
}

const dropzonePlace = (outputDir: string, destination: string): Place => {
  const dir = getDestinationDir(outputDir, destination)
  const stem = toFileStem(destination, 'destination')
  return {
    dir,
    folderOf: () => dir,
    stemOf: ({ mtime }) => `${stem}_${formatGroupDay(mtime)}`,
    dayOf: ({ mtime }) => mtime
  }
}

const placeOfGroup = (outputDir: string, group: ManifestGroup): Place => {
  if (isFlatGroup(group)) return dropzonePlace(outputDir, group.destination!)
  const { dir, baseName, dayEpoch } = getGroupProcessedDir(outputDir, group)
  return {
    dir,
    folderOf: ({ path: from }) => path.join(dir, isVideoFile(from) ? 'videos' : 'photos'),
    stemOf: () => baseName,
    dayOf: () => dayEpoch
  }
}

type Running = {
  asked: string
  done: ReturnType<typeof runProcess>
  stop: AbortController
  live: ReturnType<typeof job>
}

let queue: Running[] = []

const processingAll = () => queue.map(({ live }) => live.scope())

const processingNow = () => processingAll()[0] ?? null

/* Processing is a task of its own: the request that started it is long answered when it ends, and the
   board does not hear of the manifest this server wrote itself — so it is told, whatever the end. */
const tellBoard = async ({
  outputDir,
  manifestPath = getManifestPath(outputDir)
}: ProcessOptions) =>
  publish({ kind: 'board', stamp: await pairStamp(manifestPath).catch(() => 'gone') })

const processJumps = async (options: ProcessOptions = {}) => {
  const { manifestPath, groupIds = [], destination, fileIds } = options
  const asked = JSON.stringify([manifestPath, groupIds, destination, fileIds])
  const waiting = queue.slice(1).find((one) => one.asked === asked)
  if (waiting) return waiting.done
  const before = queue.at(-1)?.done.catch(() => undefined)
  const stop = new AbortController()
  const scope = { groupIds, destinations: destination ? [destination] : [] }
  const live = job({ type: 'process', label: '', total: 0, scope })
  if (before) live.phase('waiting')
  const done = (async () => {
    await before
    if (stop.signal.aborted) throw new ProcessingCancelled()
    if (before) live.phase('processing')
    return stoppable().run(stop.signal, () => runProcess(live, options))
  })()
  const entry: Running = { asked, done, stop, live }
  queue = [...queue, entry]
  try {
    const result = await done
    live.finish()
    return result
  } catch (e) {
    if (!stop.signal.aborted) {
      live.fail(messageOf(e))
      throw e
    }
    live.finish({ outcome: { state: 'stopped', copied: 0, skipped: 0 } })
    throw new ProcessingCancelled()
  } finally {
    queue = queue.filter((one) => one !== entry)
    await tellBoard(options)
  }
}

const cancelProcessing = (id?: string) => {
  const going = queue.filter((one) => id === undefined || one.live.id === id)
  for (const one of going) one.stop.abort()
  return going.length > 0
}

type Batch = { place: Place; files: ManifestFile[]; group?: ManifestGroup; whole: boolean }

const batchesOf = (
  manifest: Manifest,
  outputDir: string,
  { groupIds = [], destination, fileIds }: ProcessOptions
) => {
  const only = fileIds && new Set(fileIds)
  const wanted = (file: ManifestFile) => !only || only.has(file.id)
  const held = idsInJumps(manifest)
  const loose = manifest.files.filter((f) => f.destination && !held.has(f.id) && wanted(f))
  const asked = (group: ManifestGroup) =>
    groupIds.length > 0
      ? groupIds.includes(group.id)
      : !destination || group.destination === destination
  const destinations = destination
    ? [destination]
    : groupIds.length > 0
      ? []
      : [...new Set(loose.map((f) => f.destination!))]
  const batches: Batch[] = [
    ...manifest.groups
      .filter((g) => !g.freed && asked(g))
      .map((group) => ({
        place: placeOfGroup(outputDir, group),
        files: group.files.filter(wanted),
        group,
        whole: !only
      })),
    ...destinations.map((name) => ({
      place: dropzonePlace(outputDir, name),
      files: loose.filter((f) => f.destination === name),
      whole: false
    }))
  ]
  return batches.filter((batch) => batch.files.length > 0)
}

const namesTaken = (manifest: Manifest, outputDir: string, batches: Batch[]) => {
  const writing = new Set(batches.flatMap((batch) => idsOf(batch.files)))
  const byDir = new Map<string, Set<string>>()
  const namesIn = (dir: string) => {
    const names = byDir.get(dir) ?? new Set<string>()
    byDir.set(dir, names)
    return names
  }
  const hold = ({ id, processed }: ManifestFile, dir: string) => {
    if (processed && !writing.has(id)) namesIn(dir).add(path.basename(processed.path))
  }
  for (const group of manifest.groups)
    for (const file of group.files) hold(file, placeOfGroup(outputDir, group).dir)
  for (const file of manifest.files)
    if (file.destination) hold(file, getDestinationDir(outputDir, file.destination))
  return namesIn
}

const runProcess = async (preparing: ReturnType<typeof job>, options: ProcessOptions) => {
  const { outputDir = getOutputDir(), manifestPath = getManifestPath(outputDir) } = options
  const manifest = await loadManifestAsync(manifestPath)
  if (!manifest) return { copied: 0, processedGroups: 0 }
  const batches = batchesOf(manifest, outputDir, options)
  const namesIn = namesTaken(manifest, outputDir, batches)
  const groupIds = batches.flatMap(({ group }) => (group ? [group.id] : []))
  if (options.destination) preparing.widen(groupIds)

  const files = batches.flatMap((batch) => batch.files)
  const here = await mapWithLimit(files, 16, (f) => pathExists(f.path))
  const toWrite = files.filter((_, i) => here[i])
  preparing.expect(toWrite.length)
  preparing.rows(toWrite.map((f) => ({ key: f.id, name: f.filename, size: f.size })))

  const made = new Map<string, ManifestFile['processed']>()
  for (const { place, files, group, whole } of batches) {
    const names = namesIn(place.dir)
    const montage = group && !isFlatGroup(group)
    if (montage)
      await keepEdit(outputDir, place.dir, getGroupProcessedDir(outputDir, group).baseName)
    for (const file of files) {
      if (isStopped()) throw new ProcessingCancelled()
      if (!(await pathExists(file.path))) continue
      const folder = place.folderOf(file)
      await mkdir(folder, { recursive: true })
      const ext = path.extname(file.path).slice(1).toLowerCase()
      const dest = path.join(folder, makeFileName(place.stemOf(file), file.mtime, ext, names))
      await writeOne(file, dest, buildFsTime(place.dayOf(file), file.mtime), preparing)
      const { id, size, mtime } = file
      made.set(id, {
        path: dest,
        size: (await stat(dest)).size,
        at: nowSeconds(),
        source: { id, size, mtime, ...editsOf(file) }
      })
    }
    if (montage && whole) await pruneStaleMedia(place.dir, names)
  }

  await changeBoard(manifestPath, (board) => {
    for (const file of board.files) {
      const processed = made.get(file.id)
      if (processed) Object.assign(file, { processed, uploaded: undefined })
    }
  })
  console.log(`[Process] Done. Copied ${made.size} file(s).`)
  return { copied: made.size, processedGroups: groupIds.length }
}

export {
  cancelProcessing,
  getDestinationDir,
  getGroupProcessedDir,
  isFlatGroup,
  processingAll,
  processingNow,
  isTrimmed,
  processJumps,
  recodeVideo,
  shownShape,
  turnPhoto,
  writeCutProxy
}
