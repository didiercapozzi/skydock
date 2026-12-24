import { mkdir, readdir, rename, rm } from 'node:fs/promises'
import * as os from 'node:os'
import * as path from 'node:path'
import type { ProxyFact } from './boardAnswer'
import { filesAmong } from './boardFiles'
import { changeBoard, loadManifestAsync } from './manifest'
import type { Manifest, ManifestFile } from './types'
import { following, inJob, publish } from './live'
import { ORIGINAL_MISSING } from './proxyWait'
import { lastComplaint, run, runWatched, stoppable } from './tools'
import {
  ffmpegPath,
  ffprobePath,
  getManifestPath,
  getOutputDir,
  hasCommand,
  systemTool,
  isVideoFile,
  mapWithLimit
} from './utils'
import { pathExists } from './lib/fs'
import { untilQuiet } from './lib/quiet'
import { oneMorePass } from './lib/passes'
import { idsOf, messageOf } from './lib/words'

const PROXY_WIDTH = 640

const PROXY_MIN_WIDTH = 1000

const NO_FFMPEG = 'ffmpeg is not installed, so no small copy can be made'

const CONTAINER_ARGS = [
  '-f',
  'mp4',
  '-g',
  '1',
  '-bf',
  '0',
  '-c:a',
  'aac',
  '-b:a',
  '128k',
  '-movflags',
  '+faststart'
]

type ProxyEncoder = 'nvenc' | 'vaapi' | 'cpu'

const DRI_DEVICE = () => process.env.SKYDOCK_DRI_DEVICE?.trim() || '/dev/dri/renderD128'

const ENCODER_ARGS: Record<ProxyEncoder, string[]> = {
  nvenc: ['-c:v', 'h264_nvenc', '-preset', 'p4', '-tune', 'ull', '-rc', 'constqp', '-qp', '36'],
  vaapi: ['-c:v', 'h264_vaapi', '-qp', '30'],
  cpu: ['-c:v', 'libx264', '-crf', '20', '-preset', 'veryfast', '-pix_fmt', 'yuv420p']
}

const canEncode = async (program: string, args: string[], before: string[] = []) => {
  const trial = run(program, [
    '-hide_banner',
    '-loglevel',
    'error',
    ...before,
    '-f',
    'lavfi',
    '-i',
    'color=black:s=320x240:d=0.2',
    ...args,
    ...TRIAL_ARGS,
    '-f',
    'null',
    '-'
  ])
  const hung = new Promise<{ ok: false }>((resolve) =>
    setTimeout(() => resolve({ ok: false }), 20_000).unref()
  )
  return (await Promise.race([trial, hung])).ok
}

const vaapiCanScale = async (program: string) =>
  canEncode(
    program,
    [...ENCODER_ARGS.vaapi, '-vf', 'format=nv12,hwupload,scale_vaapi=w=160:h=-2'],
    ['-vaapi_device', DRI_DEVICE()]
  )

type Detected = { encoder: ProxyEncoder; cardScales: boolean; program: string }

const detectEncoder = async (): Promise<Detected> => {
  const asked = process.env.SKYDOCK_PROXY_ENCODER?.trim().toLowerCase()
  const carried = await ffmpegPath()
  if (asked === 'cpu' || asked === 'nvenc')
    return { encoder: asked, cardScales: true, program: carried }
  if (asked === 'vaapi')
    return { encoder: 'vaapi', cardScales: await vaapiCanScale(carried), program: carried }
  if (!(await hasCommand('ffmpeg'))) return { encoder: 'cpu', cardScales: false, program: carried }
  const vaapiReady = async (program: string) =>
    (await pathExists(DRI_DEVICE())) &&
    (await canEncode(
      program,
      [...ENCODER_ARGS.vaapi, '-vf', 'format=nv12,hwupload'],
      ['-vaapi_device', DRI_DEVICE()]
    ))
  const system = await systemTool('ffmpeg')
  for (const program of [carried, system].flatMap((one) => (one ? [one] : []))) {
    if (await canEncode(program, ENCODER_ARGS.nvenc))
      return { encoder: 'nvenc', cardScales: true, program }
    if (await vaapiReady(program))
      return { encoder: 'vaapi', cardScales: await vaapiCanScale(program), program }
  }
  return { encoder: 'cpu', cardScales: false, program: carried }
}

let detected: Promise<Detected> | null = null

const detection = () =>
  (detected ??= detectEncoder().then((found) => {
    console.log(`[Proxy] making small copies with ${found.encoder} through ${found.program}`)
    return found
  }))

const proxyEncoder = async () => (await detection()).encoder

const setProxyEncoder = (next: ProxyEncoder | null, cardScales = true) => {
  detected =
    next === null ? null : ffmpegPath().then((program) => ({ encoder: next, cardScales, program }))
}

const TRIAL_ARGS = CONTAINER_ARGS.filter((a, i) => a !== '-f' && CONTAINER_ARGS[i - 1] !== '-f')

const getProxyDir = (outputDir?: string) => path.join(outputDir || getOutputDir(), 'proxies')

const getCutProxyDir = (outputDir: string, groupId: string) =>
  path.join(getProxyDir(outputDir), 'cut', groupId)

const getProxyPath = (file: ManifestFile, outputDir?: string) =>
  path.join(getProxyDir(outputDir), `${file.copyOf ?? file.id}.mp4`)

const videoShape = async (src: string) => {
  if (!(await hasCommand('ffprobe'))) return null
  const ran = await run(await ffprobePath(), [
    '-v',
    'error',
    '-select_streams',
    'v:0',
    '-show_entries',
    'stream=width,height:stream_side_data=rotation',
    '-of',
    'default=nw=1',
    src
  ])
  if (!ran.ok) return null
  const out = ran.stdout
  const read = (key: string) => {
    const line = out.split(/\r?\n/).find((l) => l.startsWith(`${key}=`))
    const value = Number.parseInt(line?.slice(key.length + 1) ?? '', 10)
    return Number.isFinite(value) ? value : null
  }
  const width = read('width')
  const height = read('height')
  if (width === null || height === null) return null
  const turned = Math.abs(read('rotation') ?? 0) % 180 === 90
  return { width, height, turned }
}

const shownWidth = (shape: { width: number; height: number; turned: boolean }) =>
  shape.turned ? shape.height : shape.width

const SCALED = `scale=${PROXY_WIDTH}:-2`

const scaledOnCard = (scaler: string, turned: boolean) =>
  `${scaler}=${turned ? `w=-2:h=${PROXY_WIDTH}` : `w=${PROXY_WIDTH}:h=-2`}:format=nv12`

const readingFor = ({ encoder, cardScales }: Detected, turned: boolean) => {
  if (encoder === 'cpu') return { decode: [], filter: SCALED }
  if (encoder === 'nvenc')
    return {
      decode: ['-hwaccel', 'cuda', '-hwaccel_output_format', 'cuda'],
      filter: scaledOnCard('scale_cuda', turned)
    }
  const device = ['-vaapi_device', DRI_DEVICE()]
  return cardScales
    ? {
        decode: ['-hwaccel', 'vaapi', '-hwaccel_output_format', 'vaapi', ...device],
        filter: scaledOnCard('scale_vaapi', turned)
      }
    : { decode: ['-hwaccel', 'vaapi', ...device], filter: `${SCALED},format=nv12,hwupload` }
}

type Wanted = { src: string; dest: string; turned: boolean; onPercent: (percent: number) => void }

const buildWith = async (way: Detected, { src, dest, turned, onPercent }: Wanted) => {
  const { decode, filter } = readingFor(way, turned)
  const partial = `${dest}.${process.pid}.part`
  await mkdir(path.dirname(dest), { recursive: true })
  const cap =
    way.encoder === 'cpu' ? ['-threads', String(Math.max(1, Math.floor(os.cpus().length / 2)))] : []
  const ran = await runWatched(
    way.program,
    [
      '-y',
      ...decode,
      '-i',
      src,
      '-vf',
      filter,
      ...ENCODER_ARGS[way.encoder],
      ...cap,
      ...CONTAINER_ARGS,
      partial
    ],
    onPercent,
    undefined,
    true
  )
  if (ran.ok) {
    try {
      await rename(partial, dest)
      return { ok: true as const }
    } catch (e) {
      return { ok: false as const, reason: messageOf(e) }
    }
  }
  await rm(partial, { force: true })
  return { ok: false as const, reason: lastComplaint(ran.stderr) }
}

const onProcessor = async (): Promise<Detected> => ({
  encoder: 'cpu',
  cardScales: false,
  program: await ffmpegPath()
})

const buildProxy = async (wanted: Wanted) => {
  const way = await detection()
  const first = await buildWith(way, wanted)
  if (first.ok || way.encoder === 'cpu') return first
  const again = await buildWith(await onProcessor(), wanted)
  return again.ok ? again : first
}

const cropProxy = async (
  src: string,
  dest: string,
  cropStart: number | null | undefined,
  cropEnd: number | null | undefined
) => {
  if (!(await hasCommand('ffmpeg'))) return false
  await mkdir(path.dirname(dest), { recursive: true })
  const ran = await run(await ffmpegPath(), [
    '-y',
    ...(cropStart != null ? ['-ss', String(cropStart)] : []),
    '-i',
    src,
    ...(cropEnd != null ? ['-t', (cropEnd - (cropStart ?? 0)).toFixed(6)] : []),
    '-c',
    'copy',
    '-avoid_negative_ts',
    'make_zero',
    dest
  ])
  return ran.ok
}

const smallCopyOf = async (file: ManifestFile, outputDir?: string) => {
  if (file.small) return file.path
  const made = getProxyPath(file, outputDir)
  return (await pathExists(made)) ? made : null
}

declare global {
  var skydockProxyStops: Map<string, AbortController> | undefined
  var skydockProxyFailures: Map<string, string> | undefined
}

const stops = () => (globalThis.skydockProxyStops ??= new Map<string, AbortController>())

const failures = () => (globalThis.skydockProxyFailures ??= new Map<string, string>())

const stopOf = (file: string) => {
  const stop = stops().get(file) ?? new AbortController()
  stops().set(file, stop)
  return stop
}

const stopProxiesOf = (paths: string[]) => {
  for (const file of paths) stopOf(file).abort()
  return () => {
    for (const file of paths) stops().delete(file)
  }
}

const needsProxy = (file: ManifestFile) => isVideoFile(file.path) && !file.freed

const proxyFactOf = async (
  file: ManifestFile,
  outputDir: string | undefined,
  canMake: boolean
): Promise<ProxyFact> => {
  const small = await smallCopyOf(file, outputDir)
  if (small) return { state: file.small ? 'own' : 'ready', play: small }
  const reason = (await pathExists(file.path))
    ? (failures().get(file.path) ?? (canMake ? undefined : NO_FFMPEG))
    : ORIGINAL_MISSING
  return { state: 'none', play: file.path, ...(reason ? { reason } : {}) }
}

const statProxies = async (manifest: Manifest, outputDir?: string) => {
  const canMake = await hasCommand('ffmpeg')
  return Object.fromEntries(
    await mapWithLimit(
      manifest.files.filter(needsProxy),
      16,
      async (file) => [file.path, await proxyFactOf(file, outputDir, canMake)] as const
    )
  )
}

const tellProxy = async (file: ManifestFile, outputDir?: string) => {
  const fact = await proxyFactOf(file, outputDir, true)
  publish({
    kind: 'file-done',
    work: 'proxy',
    fileId: file.id,
    ok: fact.state !== 'none',
    proxy: { path: file.path, fact }
  })
}

const clipsWithoutOne = async (manifest: Manifest, outputDir?: string) => {
  const clips = manifest.files.filter(needsProxy)
  const waiting = await mapWithLimit(
    clips,
    16,
    async (file) => (await smallCopyOf(file, outputDir)) === null
  )
  return { clips, without: clips.filter((_, i) => waiting[i]) }
}

const lookedAt = async (files: ManifestFile[]) => {
  await untilQuiet()
  const found = await mapWithLimit(files, 4, async (file) =>
    (await pathExists(file.path)) ? [{ file, shape: await videoShape(file.path) }] : []
  )
  return found.flat()
}

type ProxyReport = { built: number; skipped: number; failed: string[]; reason?: string }

const ensureProxies = async (
  manifest: Manifest,
  outputDir?: string,
  onSmall?: (ids: Set<string>) => Promise<unknown>
) => {
  const { clips, without } = await clipsWithoutOne(manifest, outputDir)
  const report: ProxyReport = { built: 0, skipped: clips.length - without.length, failed: [] }
  if (without.length === 0 || !(await hasCommand('ffmpeg'))) return report

  const looked = await lookedAt(without)
  const small = looked.flatMap(({ file, shape }) =>
    shape !== null && shownWidth(shape) <= PROXY_MIN_WIDTH ? [file] : []
  )
  for (const file of small) file.small = true
  if (small.length > 0) await onSmall?.(new Set(idsOf(small)))
  await Promise.all(small.map((file) => tellProxy(file, outputDir)))
  report.skipped += small.length

  const toMake = [
    ...new Map(
      looked.flatMap((one) => (one.file.small ? [] : [[getProxyPath(one.file, outputDir), one]]))
    )
  ]
  if (toMake.length === 0) return report
  const rows = toMake.map(([, { file }]) => ({ key: file.id, name: file.filename, size: 0 }))
  return inJob({ type: 'proxy', label: '', rows }, async (making) => {
    for (const [dest, { file, shape }] of toMake) {
      const { id: key, path: src } = file
      await untilQuiet()
      if (stops().get(src)?.signal.aborted || !(await pathExists(src))) {
        making.row({ key, at: 'skipped' })
        continue
      }
      const { signal } = stopOf(src)
      const live = following('proxy', key)
      making.row({ key, at: 'now', part: 0 })
      const onPercent = (percent: number) => {
        live.at(percent)
        making.row({ key, at: 'now', part: percent / 100 })
      }
      const built = await stoppable().run(signal, () =>
        buildProxy({ src, dest, turned: shape?.turned ?? false, onPercent })
      )
      if (signal.aborted) {
        await rm(dest, { force: true })
        live.done(false)
        making.row({ key, at: 'skipped' })
        continue
      }
      stops().delete(src)
      if (built.ok) {
        failures().delete(src)
        report.built++
        making.row({ key, at: 'done' })
      } else {
        failures().set(src, built.reason)
        report.failed.push(file.filename)
        report.reason ??= built.reason
        making.row({ key, at: 'failed', note: built.reason })
      }
      await tellProxy(file, outputDir)
    }
    return report
  })
}

const isBeingWritten = (name: string) => {
  const pid = Number(/\.(\d+)\.part$/.exec(name)?.[1])
  if (!pid || pid === process.pid) return false
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}

const clearHalfWritten = async (dir: string) => {
  const names = await readdir(dir).catch(() => [])
  await Promise.all(
    names
      .filter((name) => name.endsWith('.part') && !isBeingWritten(name))
      .map((name) => rm(path.join(dir, name), { force: true }))
  )
}

const buildMissingProxies = oneMorePass(async (outputDir: string = getOutputDir()) => {
  const manifestPath = getManifestPath(outputDir)
  const report: ProxyReport = { built: 0, skipped: 0, failed: [] }
  await clearHalfWritten(getProxyDir(outputDir))
  failures().clear()
  for (;;) {
    const manifest = await loadManifestAsync(manifestPath)
    if (!manifest) break
    const files = manifest.files.filter((file) => !failures().has(file.path))
    const pass = await ensureProxies({ ...manifest, files }, outputDir, (ids) =>
      changeBoard(manifestPath, (board) => {
        for (const file of filesAmong(board, ids)) file.small = true
      })
    )
    report.built += pass.built
    report.skipped = pass.skipped
    report.failed.push(...pass.failed)
    report.reason ??= pass.reason
    if (pass.built === 0) break
  }
  if (report.built > 0) {
    const { encoder, cardScales } = await detection()
    console.log(
      `[Proxy] Built ${report.built} proxy file(s) in ${outputDir}/proxies using ${encoder}${
        encoder === 'vaapi' && !cardScales ? ' (resized on the processor)' : ''
      }`
    )
  }
  if (report.failed.length > 0)
    console.warn(
      `[Proxy] Could not build ${report.failed.length} of ${report.failed.length + report.built + report.skipped}: ${report.reason}\n[Proxy] ${report.failed.join(', ')}`
    )
  return report
})

export {
  buildMissingProxies,
  cropProxy,
  DRI_DEVICE,
  ensureProxies,
  getCutProxyDir,
  getProxyPath,
  needsProxy,
  ORIGINAL_MISSING,
  proxyEncoder,
  setProxyEncoder,
  smallCopyOf,
  statProxies,
  stopProxiesOf,
  videoShape
}
export type { ProxyEncoder }
