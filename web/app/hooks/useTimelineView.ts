import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { zoomAround } from '../helpers/filmTimeline'
import { followPointer } from '../helpers/pointer'

const ZOOM = { min: 2, max: 80 }
const HEAD = 150
const WHEEL_ZOOM = 0.0015
const LINE = 16
const GUIDE_LINGER = 600

type Point = { x: number; y: number }

const apart = ([a, b]: Point[]) => (a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0)
const middle = ([a, b]: Point[]) => (a && b ? (a.x + b.x) / 2 : 0)

const useTimelineView = ({
  pps,
  at,
  onZoom
}: {
  pps: number
  at: number
  onZoom: (pps: number) => void
}) => {
  const box = useRef<HTMLDivElement>(null)
  const fingers = useRef(new Map<number, Point>())
  const drags = useRef(new Map<number, () => void>())
  const [guide, setGuide] = useState<{ at: number; over: boolean } | null>(null)

  const zoomTo = (wanted: number, anchor: number, landing = anchor) => {
    const el = box.current
    const next = Math.min(ZOOM.max, Math.max(ZOOM.min, wanted))
    if (!el) return
    const scroll = zoomAround(el.scrollLeft, anchor, pps, next) + anchor - landing
    flushSync(() => onZoom(next))
    el.scrollLeft = scroll
  }
  const across = (clientX: number) =>
    Math.max(0, clientX - (box.current?.getBoundingClientRect().left ?? 0) - HEAD)

  const wheel = useEffectEvent((e: WheelEvent) => {
    const el = box.current
    if (!el) return
    const unit = e.deltaMode === 1 ? LINE : e.deltaMode === 2 ? el.clientWidth : 1
    if (e.ctrlKey) {
      e.preventDefault()
      return zoomTo(pps * Math.exp(-e.deltaY * unit * WHEEL_ZOOM), across(e.clientX))
    }
    const by = (e.deltaY || e.deltaX) * unit
    if (e.shiftKey) {
      if (el.scrollHeight <= el.clientHeight) return
      e.preventDefault()
      el.scrollTop += by
    } else if (Math.abs(e.deltaX) <= Math.abs(e.deltaY) && el.scrollWidth > el.clientWidth) {
      e.preventDefault()
      el.scrollLeft += by
    }
  })

  useEffect(() => {
    const el = box.current
    const forget = () => fingers.current.clear()
    el?.addEventListener('wheel', wheel, { passive: false })
    window.addEventListener('blur', forget)
    return () => {
      el?.removeEventListener('wheel', wheel)
      window.removeEventListener('blur', forget)
    }
  }, [])

  useEffect(() => {
    if (!guide?.over) return
    const timer = setTimeout(() => setGuide(null), GUIDE_LINGER)
    return () => clearTimeout(timer)
  }, [guide])

  const drag = (
    e: React.PointerEvent<HTMLElement>,
    move: (seconds: number, event: PointerEvent) => number | null | void,
    putBack?: () => void
  ) => {
    e.preventDefault()
    e.stopPropagation()
    if (fingers.current.size > 1) return
    const { pointerId, clientX } = e
    const over = () => {
      drags.current.delete(pointerId)
      setGuide((now) => now && { ...now, over: true })
    }
    const stop = followPointer(
      e,
      (event) => {
        const to = move((event.clientX - clientX) / pps, event)
        setGuide(typeof to === 'number' ? { at: to, over: false } : null)
      },
      over
    )
    drags.current.set(pointerId, () => {
      stop()
      over()
      putBack?.()
    })
  }

  const lift = ({ pointerId }: React.PointerEvent) => {
    fingers.current.delete(pointerId)
  }

  const touch = {
    onPointerDownCapture: ({ pointerType, pointerId, clientX, clientY }: React.PointerEvent) => {
      if (pointerType === 'touch') fingers.current.set(pointerId, { x: clientX, y: clientY })
      if (fingers.current.size > 1) for (const cancel of drags.current.values()) cancel()
    },
    onPointerMove: ({ pointerId, clientX, clientY }: React.PointerEvent) => {
      const el = box.current
      const from = fingers.current.get(pointerId)
      if (!el || !from) return
      const before = [...fingers.current.values()]
      fingers.current.set(pointerId, { x: clientX, y: clientY })
      const now = [...fingers.current.values()]
      if (now.length === 1 && !drags.current.has(pointerId)) {
        el.scrollLeft -= clientX - from.x
        el.scrollTop -= clientY - from.y
      }
      if (now.length === 2 && apart(before) > 0)
        zoomTo((pps * apart(now)) / apart(before), across(middle(before)), across(middle(now)))
    },
    onPointerUp: lift,
    onPointerCancel: lift,
    onLostPointerCapture: (e: React.PointerEvent) => {
      if (!drags.current.has(e.pointerId)) lift(e)
    }
  }

  return {
    box,
    touch,
    drag,
    guide: guide?.at ?? null,
    zoomTo: (wanted: number) => zoomTo(wanted, at * pps - (box.current?.scrollLeft ?? 0))
  }
}

type TimelineView = ReturnType<typeof useTimelineView>

export { HEAD, useTimelineView, ZOOM }
export type { TimelineView }
