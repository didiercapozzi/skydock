import { i18n } from '@lingui/core'
import { msg, t } from '@lingui/core/macro'
import type { JumpMoments, JumpTrack } from '@skydock/scripts'
import { clamp } from '../helpers/zoomView'
import { useTimeline } from '../hooks/useTimeline'
import { clock } from './utils'

const HEIGHT = 96

const ALONG = 1000

const FORCE_TO = 3

const PHASES = [
  { from: null, label: msg`in the plane`, fill: 'fill-ink-3/5' },
  { from: 'exit', label: msg`freefall`, fill: 'fill-sky-400/10' },
  { from: 'opening', label: msg`the opening`, fill: 'fill-amber-400/15' },
  { from: 'canopy', label: msg`under the canopy`, fill: 'fill-emerald-400/10' },
  { from: 'landing', label: msg`on the ground`, fill: 'fill-ink-3/5' }
] as const

type Line = {
  at: (number | null)[]
  low: number
  high: number
  stroke: string
  faint?: boolean
}

const SMOOTH_FOR = 3

const smoothed = (values: number[], rate: number) => {
  const span = Math.max(1, Math.round(SMOOTH_FOR * rate))
  return values.map((_, at) => {
    const from = Math.max(0, at - Math.floor(span / 2))
    const upto = Math.min(values.length, from + span)
    let sum = 0
    for (let one = from; one < upto; one++) sum += values[one]
    return sum / (upto - from)
  })
}

const pathOf = ({ at, low, high }: Line) => {
  const span = high - low || 1
  const step = at.length > 1 ? ALONG / (at.length - 1) : ALONG
  return at
    .map((value, point) =>
      value === null
        ? ''
        : `${at[point - 1] === undefined || at[point - 1] === null ? 'M' : 'L'}${(point * step).toFixed(1)} ${(HEIGHT - ((value - low) / span) * HEIGHT).toFixed(1)}`
    )
    .join(' ')
    .trim()
}

const reach = (values: (number | null)[]) => {
  const known = values.filter((one) => one !== null)
  return known.length > 0 ? { low: Math.min(...known), high: Math.max(...known) } : null
}

const phaseAt = (moments: JumpMoments | null | undefined, time: number) =>
  PHASES.reduce(
    (found, one) => {
      const from = one.from === null ? 0 : moments?.[one.from]
      return from !== undefined && time >= from ? one : found
    },
    PHASES[0] as (typeof PHASES)[number]
  )

const Graph = ({
  track,
  moments,
  currentTime,
  duration,
  view,
  onZoom,
  onSlide,
  joined = false,
  onSeek
}: {
  track: JumpTrack
  moments?: JumpMoments | null
  currentTime: number
  duration: number
  view?: { from: number; span: number } | null
  onZoom?: (zoom: number, offset: number) => void
  onSlide?: (offset: number) => void
  joined?: boolean
  onSeek: (seconds: number) => void
}) => {
  const { altitude, force, rate, speed } = track
  const seconds = track.seconds || 1
  const { from, span } =
    view && view.span > 0 && view.span < seconds ? view : { from: 0, span: seconds }
  const { bar, pointer } = useTimeline({ duration, from, span, onZoom, onSlide, onSeek })

  const point = Math.min(
    force.length - 1,
    Math.max(0, Math.round((currentTime / seconds) * force.length))
  )
  const along = (time: number) => (time / seconds) * ALONG
  const felt = { low: 0, high: FORCE_TO, stroke: 'stroke-sky-400' }
  const height = altitude && reach(altitude)
  const pace = speed && reach(speed)
  const lines: Line[] = [
    { ...felt, at: force, faint: true },
    { ...felt, at: smoothed(force, rate) },
    ...(height ? [{ at: altitude, ...height, stroke: 'stroke-amber-400' }] : []),
    ...(pace ? [{ at: speed, low: 0, high: pace.high, stroke: 'stroke-emerald-400' }] : [])
  ]
  const begun = PHASES.flatMap((phase) => {
    const at = phase.from === null ? 0 : moments?.[phase.from]
    return at === undefined ? [] : [{ ...phase, at }]
  })
  const extremes = reach(force.filter(Number.isFinite))
  const high = altitude?.[point] ?? null
  const fast = speed?.[point] ?? null

  return (
    <div className='flex flex-col gap-1.5'>
      <div
        ref={bar}
        data-jump-graph='true'
        aria-label={t`The jump against the clip`}
        {...pointer}
        className={`relative cursor-ew-resize touch-none overflow-hidden bg-well ${joined ? 'rounded-b-corner border-t border-line-2' : 'rounded-corner'}`}
        style={{ height: HEIGHT }}>
        <svg
          width='100%'
          height={HEIGHT}
          viewBox={`${along(from)} 0 ${along(span)} ${HEIGHT}`}
          preserveAspectRatio='none'
          className='absolute inset-0'>
          {begun.map(({ fill, at }, index) => (
            <rect
              key={fill + at}
              className={fill}
              x={along(at)}
              width={Math.max(0, along((begun[index + 1]?.at ?? seconds) - at))}
              y={0}
              height={HEIGHT}
            />
          ))}
          <line
            x1={0}
            x2={ALONG}
            y1={HEIGHT - (1 / FORCE_TO) * HEIGHT}
            y2={HEIGHT - (1 / FORCE_TO) * HEIGHT}
            className='stroke-line'
            strokeWidth={1}
            strokeDasharray='4 4'
            vectorEffect='non-scaling-stroke'
          />
          {lines.map((line, drawn) => (
            <path
              key={`${line.stroke}${drawn}`}
              d={pathOf(line)}
              fill='none'
              strokeWidth={line.faint ? 1 : 1.75}
              strokeOpacity={line.faint ? 0.3 : 1}
              vectorEffect='non-scaling-stroke'
              className={line.stroke}
            />
          ))}
        </svg>
        <div
          data-graph-playhead='true'
          className='pointer-events-none absolute top-0 bottom-0 w-0.5 -ml-px bg-white mix-blend-difference'
          style={{ left: `${clamp((currentTime - from) / span, 0, 1) * 100}%` }}
        />
      </div>
      <div className='flex flex-wrap items-center gap-x-3 gap-y-1'>
        <b className='font-display text-body font-medium'>{t`What the camera felt`}</b>
        {extremes && (
          <span
            data-graph-extremes='true'
            title={t`The least and the most the camera felt in this clip, in gravities`}
            className='inline-flex h-chip items-center gap-1 rounded-full bg-tile-1 px-2.5 font-mono text-micro font-semibold text-accent-ink'>
            {t`min`} <b className='font-semibold'>{extremes.low.toFixed(2)} g</b> · {t`max`}{' '}
            <b className='font-semibold'>{extremes.high.toFixed(2)} g</b>
          </span>
        )}
        <span className='flex-1' />
        <span className='inline-flex items-center gap-3 text-micro'>
          <span className='text-sky-500'>{t`— force`}</span>
          {altitude ? (
            <>
              <span className='text-amber-500'>{t`— height`}</span>
              <span className='text-emerald-500'>{t`— speed`}</span>
            </>
          ) : (
            <span className='text-ink-3'>{t`no height or speed — this camera wrote none`}</span>
          )}
        </span>
      </div>
      <div className='flex flex-wrap items-center gap-x-3 gap-y-0.5 font-mono text-micro text-ink-3'>
        <span
          data-graph-readout='true'
          className='text-ink-2'>
          {clock(currentTime)} ·{' '}
          <b className='font-semibold text-sky-500'>{(force[point] ?? 0).toFixed(2)} g</b>
          {high === null ? '' : ` · ${Math.round(high)} m`}
          {fast === null ? '' : ` · ${Math.round(fast)} km/h`} ·{' '}
          {i18n._(phaseAt(moments, currentTime).label)}
        </span>
      </div>
    </div>
  )
}

const JumpGraph = ({
  track,
  waiting,
  ...shown
}: Omit<Parameters<typeof Graph>[0], 'track'> & { track: JumpTrack | null; waiting: boolean }) =>
  waiting ? (
    <div className='font-mono text-micro text-ink-3'>{t`Reading what the camera measured…`}</div>
  ) : track ? (
    <Graph
      track={track}
      {...shown}
    />
  ) : null

export { JumpGraph, phaseAt }
