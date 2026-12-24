import { SHORTEST } from './filmTimeline'

type Crop = { cropStart: number | null; cropEnd: number | null }

const WHOLE: Crop = { cropStart: null, cropEnd: null }

const startingAt = (cropStart: number, { cropEnd }: Crop): Crop => ({
  cropStart,
  cropEnd: cropEnd !== null && cropEnd - cropStart >= SHORTEST ? cropEnd : null
})

const endingAt = (cropEnd: number, { cropStart }: Crop): Crop => ({
  cropStart: cropStart !== null && cropEnd - cropStart >= SHORTEST ? cropStart : null,
  cropEnd
})

const startDraggedTo = (to: number, { cropEnd }: Crop, duration: number): Crop => ({
  cropStart: Math.max(0, Math.min(to, (cropEnd ?? duration) - SHORTEST)),
  cropEnd
})

const endDraggedTo = (to: number, { cropStart }: Crop, duration: number): Crop => ({
  cropStart,
  cropEnd: Math.min(duration, Math.max(to, (cropStart ?? 0) + SHORTEST))
})

export { endDraggedTo, endingAt, startDraggedTo, startingAt, WHOLE }
export type { Crop }
