import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { clamp, zoomedView } from '../helpers/zoomView'

const TAP_PX = 2

const capture = ({ currentTarget, pointerId }: React.PointerEvent) => {
  try {
    currentTarget.setPointerCapture(pointerId)
  } catch {}
}

const useTimeline = <TGrip = never>({
  duration,
  from,
  span,
  onZoom,
  onSlide,
  onSeek,
  onDrag,
  onDrop,
  onTap
}: {
  duration: number
  from: number
  span: number
  onZoom?: (zoom: number, offset: number) => void
  onSlide?: (offset: number) => void
  onSeek: (seconds: number) => void
  onDrag?: (grip: TGrip, seconds: number) => void
  onDrop?: (grip: TGrip, seconds: number) => void
  onTap?: (grip: TGrip) => void
}) => {
  const bar = useRef<HTMLDivElement>(null)
  const held = useRef<{ x: number; grip?: TGrip; slidFrom?: number; moved?: boolean } | null>(null)
  const [dragged, setDragged] = useState<{ grip: TGrip; at: number } | null>(null)

  const share = (clientX: number) => {
    const box = bar.current?.getBoundingClientRect()
    return box?.width ? clamp((clientX - box.left) / box.width, 0, 1) : 0
  }
  const timeAt = (clientX: number) => clamp(from + share(clientX) * span, 0, duration)

  const wheel = useEffectEvent((e: WheelEvent) => {
    if (!onZoom || duration <= 0) return
    e.preventDefault()
    const next = zoomedView({
      duration,
      zoom: duration / span,
      offset: from,
      ratio: share(e.clientX),
      deltaY: e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY
    })
    onZoom(next.zoom, next.offset)
  })
  useEffect(() => {
    const el = bar.current
    el?.addEventListener('wheel', wheel, { passive: false })
    return () => el?.removeEventListener('wheel', wheel)
  }, [])

  const take = (grip: TGrip, seeks: boolean) => (e: React.PointerEvent) => {
    e.preventDefault()
    e.stopPropagation()
    capture(e)
    held.current = { x: e.clientX, grip }
    if (seeks) onSeek(timeAt(e.clientX))
  }
  const letGo = () => {
    held.current = null
    setDragged(null)
  }

  return {
    bar,
    dragged,
    take,
    pointer: {
      onPointerDown: (e: React.PointerEvent) => {
        capture(e)
        const slides = onSlide && (e.ctrlKey || e.metaKey)
        held.current = { x: e.clientX, ...(slides && { slidFrom: from }) }
        if (!slides) onSeek(timeAt(e.clientX))
      },
      onPointerMove: (e: React.PointerEvent) => {
        const now = held.current
        if (!now) return
        if (now.slidFrom !== undefined) {
          const by = (share(e.clientX) - share(now.x)) * span
          onSlide?.(clamp(now.slidFrom - by, 0, Math.max(0, duration - span)))
          return
        }
        if (Math.abs(e.clientX - now.x) > TAP_PX) now.moved = true
        const at = timeAt(e.clientX)
        onSeek(at)
        if (now.grip === undefined || !now.moved) return
        setDragged({ grip: now.grip, at })
        onDrag?.(now.grip, at)
      },
      onPointerUp: (e: React.PointerEvent) => {
        const now = held.current
        letGo()
        if (now?.grip === undefined) return
        if (now.moved) onDrop?.(now.grip, timeAt(e.clientX))
        else onTap?.(now.grip)
      },
      onPointerCancel: letGo,
      onLostPointerCapture: letGo
    }
  }
}

export { useTimeline }
