import { t } from '@lingui/core/macro'
import { MOMENTS } from '@skydock/scripts/client'
import type { Moment } from '@skydock/scripts'
import { useState } from 'react'
import { momentName } from '../helpers/moments'
import { endDraggedTo, endingAt, startDraggedTo, startingAt, WHOLE } from '../helpers/trim'
import type { Crop } from '../helpers/trim'
import { clamp, MAX_ZOOM, shownRange } from '../helpers/zoomView'
import type { Slid } from '../helpers/zoomView'
import { useTimeline } from '../hooks/useTimeline'
import { Go, Mini } from './buttons'

type Grip = 'start' | 'end' | Moment | { snapshot: number }

const THUMB_COUNT = 8

const HUNG_LOW: Record<Moment, boolean> = {
  exit: false,
  opening: true,
  canopy: false,
  landing: true
}

const CUT =
  'pointer-events-none absolute top-0 bottom-0 z-10 bg-black/55 backdrop-blur-[3px] backdrop-grayscale'

const handle = (set: boolean) =>
  `absolute top-0 bottom-0 z-20 w-3 cursor-ew-resize rounded-corner border-2 border-accent bg-pane hover:bg-accent-soft ${
    set ? '' : 'opacity-60 hover:opacity-100'
  }`

const handleAt = (along: number) => `clamp(0px, calc(${along}% - 6px), calc(100% - 12px))`

const VideoCropper = ({
  duration: lasts,
  currentTime,
  cropStart,
  cropEnd,
  zoom,
  readOnly = false,
  compact = false,
  thumbSrc,
  moments,
  snapshots = [],
  follow = null,
  snapshotAt = null,
  onSnapshot,
  onSnapshotMove,
  onMomentChange,
  onMomentDrop,
  onSeek,
  onCropChange,
  onApply,
  onZoomChange,
  joined = false,
  slid,
  onSlide
}: Crop & {
  duration: number
  currentTime: number
  zoom: number
  readOnly?: boolean
  compact?: boolean
  thumbSrc?: (seekSeconds: number) => string
  moments?: Partial<Record<Moment, number>> | null
  snapshots?: number[]
  follow?: { start: number; end: number } | null
  snapshotAt?: number | null
  onSnapshot?: (at: number) => void
  onSnapshotMove?: (from: number, to: number) => void
  onMomentChange?: (which: Moment, seconds: number) => void
  onMomentDrop?: (which: Moment, seconds: number) => void
  onSeek: (time: number) => void
  onCropChange: (range: Crop) => void
  onApply?: (range: Crop) => void
  onZoomChange: (zoom: number) => void
  joined?: boolean
  slid?: Slid | null
  onSlide?: (slid: Slid | null) => void
}) => {
  const [ownSlid, setOwnSlid] = useState<Slid | null>(null)
  const slide = onSlide ?? setOwnSlid
  const duration = lasts || 1
  const shownZoom = clamp(zoom, 1, MAX_ZOOM)
  const { from, span } = shownRange({
    duration,
    zoom,
    slid: onSlide ? (slid ?? null) : ownSlid,
    at: currentTime
  })
  const positionOf = (time: number) => clamp((time - from) / span, 0, 1) * 100
  const crop = { cropStart, cropEnd }

  const { bar, dragged, pointer, take } = useTimeline<Grip>({
    duration,
    from,
    span,
    onZoom: (next, offset) => {
      slide({ offset, at: currentTime })
      onZoomChange(next)
    },
    onSlide: (offset) => slide({ offset, at: currentTime }),
    onSeek,
    onDrag: (grip, time) => {
      if (grip === 'start') onCropChange(startDraggedTo(time, crop, duration))
      else if (grip === 'end') onCropChange(endDraggedTo(time, crop, duration))
      else if (typeof grip === 'string') onMomentChange?.(grip, time)
    },
    onDrop: (grip, time) => {
      if (typeof grip === 'object') onSnapshotMove?.(grip.snapshot, time)
      else if (grip !== 'start' && grip !== 'end') onMomentDrop?.(grip, time)
    },
    onTap: (grip) => {
      if (typeof grip === 'object') onSnapshot?.(grip.snapshot)
    }
  })
  const moved = typeof dragged?.grip === 'object' ? dragged.grip.snapshot : null

  const startAt = cropStart === null ? null : positionOf(cropStart)
  const endAt = cropEnd === null ? null : positionOf(cropEnd)
  const known = lasts > 0
  const marks = MOMENTS.flatMap((which) => {
    const at = moments?.[which]
    return !known || at === undefined ? [] : [{ which, label: momentName(which), at }]
  })

  const step = Math.max(0.5, Math.ceil((span / THUMB_COUNT) * 2) / 2)
  const pictureAt = (at: number) => {
    const time = from + ((at + 0.5) / THUMB_COUNT) * span
    return Math.min((Math.round(time / step - 0.5) + 0.5) * step, duration - 0.1)
  }

  return (
    <div
      data-video-cropper='true'
      inert={!known}
      className='w-full select-none'>
      <div className='mb-1.5 flex items-center gap-2.5 font-mono text-micro text-ink-3 tabular-nums'>
        <span data-zoom-display='true'>{shownZoom.toFixed(shownZoom < 2 ? 2 : 1)}x</span>
        {shownZoom !== 1 && (
          <button
            type='button'
            data-action='reset-zoom'
            onClick={() => {
              slide(null)
              onZoomChange(1)
            }}
            className='rounded-corner bg-well px-2 font-sans text-micro leading-5 font-semibold text-ink-2 hover:bg-line hover:text-ink'>
            {t`Reset`}
          </button>
        )}
        {!compact && (
          <>
            <span data-current-time='true'>{currentTime.toFixed(2)}s</span>
            <span>/</span>
            <span data-duration='true'>{duration.toFixed(2)}s</span>
          </>
        )}
      </div>
      <div
        ref={bar}
        data-crop-bar='true'
        {...pointer}
        className={`relative h-12 cursor-crosshair overflow-hidden bg-well ${joined ? 'rounded-t-corner' : 'rounded-corner'}`}>
        {thumbSrc && (
          <div
            data-thumbs='true'
            className='absolute inset-0 flex pointer-events-none'>
            {Array.from({ length: THUMB_COUNT }, (_, at) => (
              <img
                key={at}
                data-thumb='true'
                src={thumbSrc(pictureAt(at))}
                alt=''
                draggable={false}
                decoding='async'
                className='h-full object-cover pointer-events-none'
                style={{ width: `${100 / THUMB_COUNT}%` }}
              />
            ))}
          </div>
        )}
        {marks.map(({ which, label, at }) => {
          const seconds = at.toFixed(1)
          return (
            <div
              key={which}
              data-moment={which}
              onPointerDown={take(which, true)}
              title={
                onMomentChange
                  ? t`${label} — ${seconds}s, drag to correct`
                  : t`${label} — ${seconds}s`
              }
              className={`absolute top-0 bottom-0 z-20 w-3 -ml-1.5 ${
                onMomentChange ? 'cursor-ew-resize' : 'pointer-events-none'
              }`}
              style={{ left: `${positionOf(at)}%` }}>
              <div className='pointer-events-none absolute top-0 bottom-0 left-1/2 -ml-px w-0.5 bg-ink' />
              <span
                className={`pointer-events-none absolute rounded-corner bg-ink px-1 font-mono text-micro leading-3.5 font-medium tracking-eyebrow text-pane whitespace-nowrap uppercase ${
                  positionOf(at) > 88 ? 'right-1.5' : 'left-1.5'
                } ${HUNG_LOW[which] ? 'bottom-0.5' : 'top-0.5'}`}>
                {label}
              </span>
            </div>
          )
        })}
        {follow && known && (
          <div
            data-follow=''
            title={t`Following from ${follow.start.toFixed(1)}s to ${follow.end.toFixed(1)}s`}
            className='pointer-events-none absolute bottom-0 z-30 h-1.5 rounded-corner bg-pick'
            style={{
              left: `${positionOf(follow.start)}%`,
              width: `${Math.max(0.5, positionOf(follow.end) - positionOf(follow.start))}%`
            }}
          />
        )}
        {(known ? snapshots : []).map((at) => (
          <button
            key={at}
            type='button'
            data-snapshot={at}
            data-selected={snapshotAt === at}
            aria-label={t`Snapshot at ${at.toFixed(1)}s`}
            title={t`Snapshot at ${at.toFixed(1)}s`}
            onPointerDown={take({ snapshot: at }, false)}
            onClick={(e) => e.detail === 0 && onSnapshot?.(at)}
            className={`absolute bottom-0 z-40 -ml-2 size-4 rotate-45 border border-pane ${
              snapshotAt === at ? 'bg-accent' : 'bg-pick'
            } ${onSnapshot ? 'cursor-pointer' : 'pointer-events-none'}`}
            style={{ left: `${positionOf(moved === at && dragged ? dragged.at : at)}%` }}
          />
        ))}
        <div
          data-playhead='true'
          className='absolute top-0 bottom-0 w-4 -ml-2 cursor-ew-resize z-30 pointer-events-none'
          style={{ left: `${positionOf(currentTime)}%` }}>
          <div className='pointer-events-none absolute top-0 bottom-0 left-1/2 -ml-px w-0.5 bg-accent' />
        </div>
        {!readOnly && (
          <>
            <div
              data-crop-start-handle='true'
              data-set={startAt !== null}
              onPointerDown={take('start', true)}
              title={startAt === null ? t`Drag to trim the start` : undefined}
              className={handle(startAt !== null)}
              style={{ left: handleAt(startAt ?? positionOf(0)) }}
            />
            <div
              data-crop-end-handle='true'
              data-set={endAt !== null}
              onPointerDown={take('end', true)}
              title={endAt === null ? t`Drag to trim the end` : undefined}
              className={handle(endAt !== null)}
              style={{ left: handleAt(endAt ?? positionOf(duration)) }}
            />
          </>
        )}
        {startAt !== null && startAt > 0 && (
          <div
            data-crop-cut='before'
            className={CUT}
            style={{ left: 0, width: `${startAt}%` }}
          />
        )}
        {endAt !== null && endAt < 100 && (
          <div
            data-crop-cut='after'
            className={CUT}
            style={{ left: `${endAt}%`, width: `${100 - endAt}%` }}
          />
        )}
        {!readOnly && startAt !== null && endAt !== null && (
          <div
            data-crop-range='true'
            className='pointer-events-none absolute top-0 bottom-0 border-x border-accent'
            style={{ left: `${startAt}%`, width: `${endAt - startAt}%` }}
          />
        )}
      </div>
      {!readOnly && !compact && (
        <div className='mt-2.5 flex flex-wrap gap-1.5'>
          <Mini
            onClick={() =>
              onCropChange(startingAt(currentTime, crop, duration))
            }>{t`Start here`}</Mini>
          <Mini
            onClick={() => onCropChange(endingAt(currentTime, crop, duration))}>{t`End here`}</Mini>
          <Go onClick={() => onApply?.(crop)}>{t`Apply`}</Go>
          {(startAt !== null || endAt !== null) && (
            <Mini
              onClick={() => {
                onCropChange(WHOLE)
                onApply?.(WHOLE)
              }}>
              {t`Reset trim`}
            </Mini>
          )}
        </div>
      )}
    </div>
  )
}

export { VideoCropper }
