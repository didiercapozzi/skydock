import { SHORTEST } from './filmTimeline'

type Crop = { cropStart: number | null; cropEnd: number | null }

const WHOLE: Crop = { cropStart: null, cropEnd: null }

const startDraggedTo = (to: number, { cropEnd }: Crop, duration: number): Crop => ({
  cropStart: Math.max(0, Math.min(to, (cropEnd ?? duration) - SHORTEST)),
  cropEnd
})

const endDraggedTo = (to: number, { cropStart }: Crop, duration: number): Crop => ({
  cropStart,
  cropEnd: Math.min(duration, Math.max(to, (cropStart ?? 0) + SHORTEST))
})

const startingAt = (at: number, { cropStart, cropEnd }: Crop, duration: number) => {
  const passed = cropEnd !== null && cropEnd - at < SHORTEST
  return startDraggedTo(at, { cropStart, cropEnd: passed ? null : cropEnd }, duration)
}

const endingAt = (at: number, { cropStart, cropEnd }: Crop, duration: number) => {
  const passed = cropStart !== null && at - cropStart < SHORTEST
  return endDraggedTo(at, { cropStart: passed ? null : cropStart, cropEnd }, duration)
}

export { endDraggedTo, endingAt, startDraggedTo, startingAt, WHOLE }
export type { Crop }
