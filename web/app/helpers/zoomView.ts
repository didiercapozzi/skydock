const MAX_ZOOM = 10

const clamp = (value: number, least: number, most: number) => Math.min(most, Math.max(least, value))

type Slid = { offset: number; at: number }

const shownRange = (view: { duration: number; zoom: number; slid: Slid | null; at: number }) => {
  const { duration, zoom, slid, at } = view
  const span = duration / clamp(zoom, 1, MAX_ZOOM)
  const { offset, at: left } = slid ?? { offset: 0, at: null }
  return {
    from: clamp(left === at ? offset : clamp(offset, at - span, at), 0, duration - span),
    span
  }
}

const zoomedView = (view: {
  duration: number
  zoom: number
  offset: number
  ratio: number
  deltaY: number
}) => {
  const { duration, zoom, offset, ratio, deltaY } = view
  const span = duration / zoom
  const under = offset + ratio * span
  const next = clamp(zoom * Math.exp(-deltaY * 0.002), 1, MAX_ZOOM)
  const nextSpan = duration / next
  return {
    zoom: next,
    offset: clamp(under - ratio * nextSpan, 0, Math.max(0, duration - nextSpan))
  }
}

export { clamp, MAX_ZOOM, shownRange, zoomedView }
export type { Slid }
