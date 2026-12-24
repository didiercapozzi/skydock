import { cameraKey } from './cameraMounts'
import type { SeenClip } from './kioCamera'

type Met = { key: string; asks: boolean; fresh: number | null; counting: Promise<void> }

type Wanted = { mount: string; only?: ReadonlySet<string> }

type Kde = {
  cameras: string[]
  seen: Map<string, { done: boolean; clips: SeenClip[] }>
  usb?: string | null
  usbChangedAt: number
  askedAt: number
}

type Cameras = {
  met: Map<string, Met>
  queue: Wanted[]
  copying: (Wanted & { stop: AbortController }) | null
  kde: Kde
  stopWatching?: () => void
}

declare global {
  var skydockCameras: Cameras | undefined
}

const cameras = (): Cameras =>
  (globalThis.skydockCameras ??= {
    met: new Map(),
    queue: [],
    copying: null,
    kde: { cameras: [], seen: new Map(), usbChangedAt: 0, askedAt: 0 }
  })

const cameraCopying = () => cameras().copying !== null || cameras().queue.length > 0

const camerasSeenThroughKde = () => cameras().kde.cameras

const seenOnCamera = (camera: string) =>
  cameras().kde.seen.get(camera) ?? { done: false, clips: [] }

const keyOfMount = async (mount: string) => cameras().met.get(mount)?.key ?? cameraKey(mount)

export { cameraCopying, cameras, camerasSeenThroughKde, keyOfMount, seenOnCamera }
export type { Cameras, Wanted }
