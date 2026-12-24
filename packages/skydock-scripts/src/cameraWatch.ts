import { readdir } from 'node:fs/promises'
import * as path from 'node:path'
import { gatherArrivals, putOnBoard } from './arrivals'
import { listCamera, listCameraThroughKde } from './cameraFiles'
import { cameras } from './cameraMemory'
import type { Wanted } from './cameraMemory'
import { cameraKey, cameraName, cameraRoots, mountedCameras, overMtp } from './cameraMounts'
import { catchUp } from './catchUp'
import { CameraGone, CopyStopped, copyCamera } from './copy'
import type { Copied, CopyProgress } from './copy'
import { kioReader } from './kio'
import { camerasThroughKde, copyOverKio, isKioCamera } from './kioCamera'
import type { SeenClip } from './kioCamera'
import {
  forgetCamera,
  knownCameras,
  rememberCamera,
  setCameraAuto,
  touchCamera
} from './knownCameras'
import { singleFlight } from './lib/singleFlight'
import { every } from './lib/watching'
import { messageOf } from './lib/words'
import { job, publish } from './live'
import type { JobOutcome } from './liveShape'
import { scanMedia } from './scan'
import { getTrashDir } from './utils'

const EVERY_MS = 2000
const ASK_FOR_MS = 15_000
const ASK_EVERY_MS = 30_000

const usbDevices = async () => {
  const root = '/dev/bus/usb'
  try {
    const devices = await Promise.all(
      (await readdir(root)).map(async (bus) =>
        (await readdir(path.join(root, bus))).map((device) => `${bus}/${device}`)
      )
    )
    return devices.flat().sort().join(' ')
  } catch {
    return null
  }
}

const askKde = singleFlight(async (find: () => Promise<string[]> = camerasThroughKde) => {
  const { copying, kde } = cameras()
  if (copying || (await cameraRoots()).length === 0) return
  const usb = await usbDevices()
  const now = Date.now()
  if (usb !== kde.usb) Object.assign(kde, { usb, usbChangedAt: now })
  const enough =
    usb === null ? now - kde.askedAt < ASK_EVERY_MS : now - kde.usbChangedAt > ASK_FOR_MS
  if (enough) return
  kde.askedAt = now
  kde.cameras = await find()
})

const goOverKde = async (options: Omit<Parameters<typeof copyOverKio>[0], 'reader' | 'onClip'>) => {
  const reader = await kioReader()
  if (!reader) throw new CameraGone('KDE no longer reaches this camera.')
  const seen = { done: false, clips: [] as SeenClip[] }
  cameras().kde.seen.set(options.camera, seen)
  try {
    return await copyOverKio({ ...options, reader, onClip: (clip) => seen.clips.push(clip) })
  } finally {
    seen.done = true
  }
}

const sayCameras = () => {
  const known = knownCameras().map(({ key, name, auto, lastSeen }) => ({
    key,
    name,
    auto,
    lastSeen
  }))
  const met = [...cameras().met].sort(([a], [b]) => (a < b ? -1 : 1))
  publish({
    kind: 'cameras',
    mounted: met.map(([mount, { key, fresh }]) => {
      const kept = known.find((one) => one.key === key)
      return {
        camera: cameraName(mount),
        mount,
        over: overMtp(mount) ? ('mtp' as const) : ('drive' as const),
        key,
        known: kept !== undefined,
        auto: kept?.auto ?? false,
        fresh
      }
    }),
    known,
    prompts: met.flatMap(([mount, { asks }]) => (asks ? [mount] : []))
  })
}

const newFilesOn = async (mount: string, outputDir: string) => {
  if (isKioCamera(mount)) await goOverKde({ camera: mount, outputDir, fetch: () => false })
  const { files } = isKioCamera(mount)
    ? await listCameraThroughKde(mount, outputDir)
    : await listCamera(mount, outputDir, getTrashDir())
  return files.filter((file) => file.state === 'missing').length
}

const count = (mount: string, outputDir: string) => {
  const met = cameras().met.get(mount)
  if (!met) return
  met.fresh = null
  met.counting = met.counting.then(async () => {
    met.fresh = await newFilesOn(mount, outputDir).catch(() => null)
    sayCameras()
  })
}

const copyOff = async ({ mount, only }: Wanted, { signal }: AbortController, outputDir: string) => {
  const copying = job({
    type: 'camera-copy',
    label: cameraName(mount),
    total: 0,
    record: { kind: 'camera', outputDir, quietIfIdle: true, passOver: true }
  })
  const arrived: string[] = []
  let last: CopyProgress = { done: 0, total: 0, copied: 0, skipped: 0 }
  const onProgress = (progress: CopyProgress) => {
    last = progress
    const { done, total, files, part = 0 } = progress
    copying.expect(total)
    copying.at(done)
    if (files) copying.rows(files.map((file, at) => ({ key: String(at), ...file })))
    if (progress.last)
      copying.row({
        key: String(done - 1),
        at: progress.last === 'copied' ? 'done' : progress.last
      })
    if (done < total) copying.row({ key: String(done), at: 'now', part })
  }
  const onCopied = async (copied: Copied) => {
    await putOnBoard(outputDir, copied)
    arrived.push(copied.id)
  }
  const gather = async () => {
    if (last.copied > (await gatherArrivals(outputDir, arrived))) await scanMedia({ outputDir })
  }
  const outcome = (state: JobOutcome['state']) => ({
    state,
    copied: last.copied,
    skipped: last.skipped,
    ...(last.unreadable ? { unreadable: last.unreadable } : {})
  })
  const options = { outputDir, onProgress, onCopied, stop: signal }
  try {
    last = isKioCamera(mount)
      ? await goOverKde({ ...options, camera: mount, fetch: only && (({ url }) => only.has(url)) })
      : await copyCamera({ ...options, cameraDir: path.join(mount, 'DCIM'), only })
    await gather()
    copying.finish({ outcome: outcome('done') })
  } catch (e) {
    await gather().catch(() => undefined)
    const reason = messageOf(e)
    if (e instanceof CameraGone) copying.finish({ outcome: outcome('gone'), reason })
    else if (e instanceof CopyStopped) copying.finish({ outcome: outcome('stopped'), reason })
    else copying.fail(reason, outcome('failed'))
  }
  if (last.copied > 0) void catchUp(outputDir)
}

const copyQueued = async (outputDir: string) => {
  const state = cameras()
  if (state.copying) return
  for (let next = state.queue.shift(); next; next = state.queue.shift()) {
    const { mount } = next
    const stop = new AbortController()
    state.copying = { ...next, stop }
    await copyOff(next, stop, outputDir)
    state.copying = null
    const key = state.met.get(mount)?.key
    if (!knownCameras().some((known) => known.auto && known.key === key)) count(mount, outputDir)
  }
}

const covers = ({ mount, only }: Wanted, asked: Wanted) =>
  mount === asked.mount &&
  (!only || (asked.only !== undefined && [...asked.only].every((file) => only.has(file))))

const want = (asked: Wanted) => {
  const state = cameras()
  if ([...state.queue, state.copying].some((one) => one && covers(one, asked))) return
  state.queue = [...state.queue.filter((one) => !covers(asked, one)), asked]
}

const meet = async (mount: string, outputDir: string, mountinfo?: string) => {
  const key = await cameraKey(mount, mountinfo)
  const known = knownCameras().find((one) => one.key === key)
  cameras().met.set(mount, { key, asks: !known, fresh: null, counting: Promise.resolve() })
  await touchCamera(key)
  if (known?.auto) want({ mount })
  else count(mount, outputDir)
}

const leave = async (mount: string) => {
  const state = cameras()
  const key = state.met.get(mount)?.key
  state.met.delete(mount)
  state.kde.seen.delete(mount)
  state.queue = state.queue.filter((one) => one.mount !== mount)
  if (key) await touchCamera(key)
}

const lookForCameras = singleFlight(async (outputDir: string, mountinfo?: string) => {
  const { met, kde } = cameras()
  void askKde().catch(() => undefined)
  const now = new Set([...(await mountedCameras(mountinfo)), ...kde.cameras])
  for (const mount of now) if (!met.has(mount)) await meet(mount, outputDir, mountinfo)
  for (const mount of [...met.keys()]) if (!now.has(mount)) await leave(mount)
  sayCameras()
  void copyQueued(outputDir)
})

const answerCamera = async (
  outputDir: string,
  answer:
    | { remember: string; auto: boolean; copy: boolean }
    | { forget: string }
    | { auto: { key: string; on: boolean } }
) => {
  if ('remember' in answer) {
    const { remember: key, auto, copy } = answer
    const [mount, met] = [...cameras().met].find(([, one]) => one.key === key) ?? []
    const name =
      knownCameras().find((one) => one.key === key)?.name ?? (mount ? cameraName(mount) : key)
    await rememberCamera({ key, name, auto })
    if (met) met.asks = false
    if (mount && copy) void copyAgain(outputDir, mount, [mount])
  } else if ('forget' in answer) await forgetCamera(answer.forget)
  else await setCameraAuto(answer.auto.key, answer.auto.on)
  sayCameras()
}

const watchCameras = async (outputDir: string) => {
  const state = cameras()
  state.stopWatching?.()
  state.stopWatching = undefined
  if ((await cameraRoots()).length > 0)
    state.stopWatching = every(EVERY_MS, () => lookForCameras(outputDir))
}

const copyAgain = async (
  outputDir: string,
  camera?: string,
  mounts?: string[],
  only?: ReadonlySet<string>
) => {
  const { met, kde } = cameras()
  const here = [...(mounts ?? (await mountedCameras())), ...kde.cameras]
  const wanted = here.filter((mount) => (camera ? mount === camera : !met.get(mount)?.asks))
  for (const mount of wanted) want({ mount, only })
  void copyQueued(outputDir)
  return wanted.length
}

const stopCameraCopy = () => {
  const state = cameras()
  const { copying, queue } = state
  state.queue = []
  copying?.stop.abort()
  return copying !== null || queue.length > 0
}

export { answerCamera, askKde, copyAgain, lookForCameras, stopCameraCopy, watchCameras }
