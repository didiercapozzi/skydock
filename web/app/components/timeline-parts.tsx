import { t } from '@lingui/core/macro'
import { clipLength, musicFadesOf, musicLevelAt, speedOf } from '@skydock/scripts/client'
import type { EditClip, EditMarker, EditMusic, EditSource, FilmEdit } from '@skydock/scripts/client'
import {
  clockOf,
  FADE,
  fadeMost,
  layerRows,
  setFade,
  setMusicFade,
  stackClusters,
  toggleMusicFade,
  unturnedFrame
} from '../helpers/filmTimeline'
import type { Overlap, Selected, Stretch } from '../helpers/filmTimeline'
import { foldLane, useFoldedLanes } from '../hooks/useFoldedLanes'
import type { Lane as LaneName } from '../hooks/useFoldedLanes'
import { HEAD } from '../hooks/useTimelineView'
import { Slider } from './film-fields'
import { Icon } from './icons'
import { getThumbUrl } from './utils'

const FRAME = 56
const ENVELOPE_STEP = 0.25
const STACK_ROW = 22
const STACK_MOST = 6
const FOLDED_HEIGHT = 30
const HATCH =
  'repeating-linear-gradient(135deg, transparent 0 4px, color-mix(in srgb, currentColor 22%, transparent) 4px 8px)'

const Lane = ({
  name,
  tag,
  note,
  height,
  fold,
  children
}: {
  name: string
  tag: string
  note: string
  height: number
  fold?: { folded: boolean; onToggle: () => void } | false
  children: React.ReactNode
}) => {
  const folding =
    fold &&
    (fold.folded ? t`Open the stacked rows of ${name}` : t`Fold the stacked rows of ${name}`)
  return (
    <div
      style={{ height }}
      className='flex border-b border-line'>
      <span
        style={{ width: HEAD }}
        className='sticky left-0 z-10 flex flex-none flex-col justify-center gap-px border-r border-line bg-pane px-2.5'>
        <span className='flex items-center gap-1.5 text-body font-medium'>
          {name}
          <span className='rounded-corner border border-line px-1 font-mono text-micro text-ink-3'>
            {tag}
          </span>
          {fold && folding && (
            <button
              type='button'
              aria-label={folding}
              aria-expanded={!fold.folded}
              title={folding}
              onClick={fold.onToggle}
              className='inline-grid size-5 flex-none cursor-pointer place-items-center rounded-corner border-0 bg-transparent p-0 text-ink-3 hover:bg-well hover:text-ink'>
              <Icon
                name='chevron'
                size={12}
                className={fold.folded ? '-rotate-90' : ''}
              />
            </button>
          )}
        </span>
        <span className='text-micro text-ink-3'>{note}</span>
      </span>
      <div className='relative flex-1'>{children}</div>
    </div>
  )
}

type Row = Pick<React.CSSProperties, 'top' | 'height'>

/* A lane of stacked items keeps one comfortable row when there is only one and slim rows when there are
   several, and never grows past a few of them: the rest is squeezed in, so a crowded lane does not push
   the video away. */
const rowBox = (row: number, rows: number): Row =>
  rows > 1
    ? { top: `calc(${(row / rows) * 100}% + 2px)`, height: `calc(${100 / rows}% - 4px)` }
    : { top: 6, height: 'calc(100% - 12px)' }

const StackedLane = ({
  lane,
  tall,
  stretches,
  pps,
  counted,
  children,
  ...said
}: {
  lane: LaneName
  name: string
  tag: string
  note: string
  tall: number
  stretches: Stretch[]
  pps: number
  counted: (many: number) => string
  children: (rowOf: (id: string) => Row | null, folded: boolean) => React.ReactNode
}) => {
  const stacks = stackClusters(stretches).filter(({ ids }) => ids.length > 1)
  const folded = useFoldedLanes()[lane] && stacks.length > 0
  const row = layerRows(stretches)
  const rows = Math.max(1, ...[...row.values()].map((one) => one + 1))
  const stackedHeight = Math.max(tall, Math.min(rows, STACK_MOST) * STACK_ROW + 8)
  const hidden = new Set(folded ? stacks.flatMap(({ ids }) => ids) : [])
  return (
    <Lane
      {...said}
      height={folded ? FOLDED_HEIGHT : rows > 1 ? stackedHeight : tall}
      fold={stacks.length > 0 && { folded, onToggle: () => foldLane(lane, !folded) }}>
      {folded &&
        stacks.map(({ ids, at, until }) => (
          <button
            key={ids.join('+')}
            type='button'
            onClick={() => foldLane(lane, false)}
            title={t`Open this stack: ${counted(ids.length)}`}
            style={{
              left: at * pps,
              width: Math.max(8, (until - at) * pps - 2),
              ...rowBox(0, 1)
            }}
            className='absolute cursor-pointer truncate rounded-corner border border-dashed border-line-strong bg-well px-2 text-left text-micro font-semibold text-ink-2 hover:bg-accent-soft'>
            {counted(ids.length)}
          </button>
        ))}
      {children(
        (id) => (hidden.has(id) ? null : folded ? rowBox(0, 1) : rowBox(row.get(id) ?? 0, rows)),
        folded
      )}
    </Lane>
  )
}

const FadeHandle = ({
  side,
  name,
  seconds,
  pps,
  shown,
  onGrab,
  onNudge
}: {
  side: 'fadeIn' | 'fadeOut'
  name: string
  seconds: number
  pps: number
  shown: boolean
  onGrab: (e: React.PointerEvent<HTMLSpanElement>) => void
  onNudge: (seconds: number) => void
}) => {
  const [edge, inwards] = side === 'fadeIn' ? (['left', 1] as const) : (['right', -1] as const)
  return (
    <span
      role='slider'
      tabIndex={0}
      aria-label={side === 'fadeIn' ? t`Fade in of ${name}` : t`Fade out of ${name}`}
      aria-valuemin={0}
      aria-valuenow={seconds}
      aria-valuetext={clockOf(seconds)}
      onPointerDown={onGrab}
      onKeyDown={(e) => {
        if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return
        e.preventDefault()
        e.stopPropagation()
        onNudge((e.key === 'ArrowRight' ? inwards : -inwards) * (e.shiftKey ? 1 : 0.1))
      }}
      style={{ [edge]: seconds * pps + 6 }}
      className={`absolute top-0.5 z-5 size-3 cursor-ew-resize touch-none rounded-full border-2 border-accent bg-pane focus-visible:opacity-100 group-hover:opacity-100 ${
        shown ? 'opacity-100' : 'opacity-0'
      }`}
    />
  )
}

const Ramps = ({ fadeIn, fadeOut, pps }: { fadeIn: number; fadeOut: number; pps: number }) => (
  <>
    {fadeIn > 0 && (
      <span
        aria-hidden='true'
        data-fade='in'
        style={{ width: fadeIn * pps, clipPath: 'polygon(0 0, 100% 0, 0 100%)' }}
        className='pointer-events-none absolute inset-y-0 left-0 bg-scrim'
      />
    )}
    {fadeOut > 0 && (
      <span
        aria-hidden='true'
        data-fade='out'
        style={{ width: fadeOut * pps, clipPath: 'polygon(0 0, 100% 0, 100% 100%)' }}
        className='pointer-events-none absolute inset-y-0 right-0 bg-scrim'
      />
    )}
  </>
)

const Edge = ({
  side,
  label,
  look = 'hover:bg-accent/40',
  onGrab
}: {
  side: 'start' | 'end'
  label: string
  look?: string
  onGrab: (e: React.PointerEvent<HTMLSpanElement>) => void
}) => (
  <span
    onPointerDown={onGrab}
    aria-label={label}
    className={`absolute inset-y-0 z-5 w-2 cursor-ew-resize ${side === 'start' ? 'left-0' : 'right-0'} ${look}`}
  />
)

const Block = ({
  item: { kind, id },
  at,
  seconds,
  pps,
  row,
  title,
  look,
  picked,
  onPress,
  children
}: {
  item: Selected
  at: number
  seconds: number
  pps: number
  row: Row
  title?: string | undefined
  look: string
  picked: boolean
  onPress: (e: React.PointerEvent<HTMLDivElement>) => void
  children: React.ReactNode
}) => (
  <div
    data-item={`${kind}:${id}`}
    title={title}
    onPointerDown={onPress}
    style={{ left: at * pps, width: Math.max(8, seconds * pps - 2), ...row }}
    className='group absolute cursor-grab'>
    <div
      className={`relative size-full truncate rounded-corner text-micro leading-text font-semibold ${look} ${
        picked ? 'shadow-ring-2' : 'shadow-hairline'
      }`}>
      {children}
    </div>
  </div>
)

const pictureLook = ({ frame, rotation = 0 }: EditClip): React.CSSProperties => {
  const box = frame && unturnedFrame(frame, rotation)
  return {
    objectViewBox:
      box &&
      `inset(${box.y * 100}% ${(1 - box.x - box.width) * 100}% ${(1 - box.y - box.height) * 100}% ${box.x * 100}%)`,
    ...(rotation % 180 === 0
      ? {
          inset: 0,
          width: '100%',
          height: '100%',
          transform: rotation ? `rotate(${rotation}deg)` : undefined
        }
      : {
          left: '50%',
          top: '50%',
          width: '100cqh',
          height: '100cqw',
          transform: `translate(-50%, -50%) rotate(${rotation}deg)`
        })
  }
}

const Thumbs = ({ clip, source, pps }: { clip: EditClip; source: EditSource; pps: number }) => (
  <span className='pointer-events-none absolute inset-0 flex'>
    {Array.from({ length: Math.ceil((clipLength(clip) * pps) / FRAME) }, (_, i) => {
      const seconds = Math.round(clip.start + (i * FRAME * speedOf(clip)) / pps)
      return (
        <span
          key={i}
          className='relative h-full w-14 flex-none overflow-hidden border-r border-black/20 bg-well [container-type:size]'>
          <img
            src={getThumbUrl(source.play, Math.max(0, Math.min(clip.end - 0.1, seconds)), 160)}
            alt=''
            loading='lazy'
            draggable={false}
            style={pictureLook(clip)}
            className='absolute object-cover'
          />
        </span>
      )
    })}
  </span>
)

const MarkerFlag = ({ mark, left }: { mark: EditMarker; left: number }) => (
  <span
    data-marker=''
    title={mark.label}
    style={{ left }}
    className='pointer-events-none absolute inset-y-0 w-0.5 bg-accent'>
    <span className='absolute bottom-1 left-1 max-w-24 truncate rounded-full bg-accent px-1.5 text-micro font-semibold text-on-accent'>
      {mark.label}
    </span>
  </span>
)

const MusicEnvelope = ({
  piece,
  edit: { music, underSound },
  spans,
  pps
}: {
  piece: EditMusic
  edit: FilmEdit
  spans: Parameters<typeof musicLevelAt>[2]
  pps: number
}) => {
  const length = clipLength(piece)
  const fades = musicFadesOf(piece, music)
  const points = Array.from({ length: Math.floor(length / ENVELOPE_STEP) + 1 }, (_, i) => {
    const into = i * ENVELOPE_STEP
    const level = musicLevelAt(piece, underSound, spans, piece.at + into, music, fades)
    return `${into * pps},${(1 - level) * 100}`
  })
  return (
    <svg
      aria-hidden='true'
      preserveAspectRatio='none'
      viewBox={`0 0 ${Math.max(1, length * pps)} 100`}
      className='pointer-events-none absolute inset-0 h-full w-full text-up'>
      <polyline
        points={points.join(' ')}
        fill='none'
        stroke='currentColor'
        strokeWidth='2'
        vectorEffect='non-scaling-stroke'
      />
    </svg>
  )
}

const Sign = ({ crossed }: { crossed: boolean }) => (
  <svg
    aria-hidden='true'
    viewBox='0 0 24 24'
    width='10'
    height='10'
    fill='none'
    stroke='currentColor'
    strokeWidth='3'
    strokeLinecap='round'>
    <path d={crossed ? 'M4 4l16 16M20 4 4 20' : 'M4 9h16M4 15h16'} />
  </svg>
)

const nameIn = (edit: FilmEdit, kind: Overlap['kind'], id: string) =>
  edit[kind].find((one) => one.id === id)?.name ?? ''

/* Where one item gives way to another — or, for music that is mixed, does not — drawn the same on the video
   and on the music: a band over the stretch they share, with a cross where they are faded one into the other
   and hatching where both are heard as they are, and a small button that picks the item that comes in, whose
   Inspector holds the transition. The band takes no pointer of its own, so the clips and pieces under it are
   moved and trimmed as ever. */
const OverlapBand = ({
  overlap: { kind, id, beforeId, at, seconds, crossfade },
  edit,
  pps,
  open,
  onPress
}: {
  overlap: Overlap
  edit: FilmEdit
  pps: number
  open: boolean
  onPress: () => void
}) => {
  const length = seconds.toFixed(1)
  const [before, after] = [nameIn(edit, kind, beforeId), nameIn(edit, kind, id)]
  const said = crossfade
    ? t`Crossfade of ${length} seconds, from ${before} into ${after}`
    : t`Mixed: ${before} and ${after} are heard together for ${length} seconds`
  return (
    <span
      style={{
        left: at * pps,
        width: Math.max(10, seconds * pps),
        backgroundImage: crossfade ? undefined : HATCH
      }}
      className={`pointer-events-none absolute inset-y-0 z-10 flex items-start justify-center overflow-hidden border-x ${
        crossfade
          ? 'border-accent bg-accent/15 text-accent-ink'
          : 'border-line-strong bg-well/50 text-ink-3'
      }`}>
      <button
        type='button'
        aria-label={said}
        title={said}
        aria-expanded={open}
        data-seam={kind}
        onPointerDown={(e) => {
          e.stopPropagation()
          onPress()
        }}
        className='pointer-events-auto mt-0.5 inline-flex h-4.5 max-w-full cursor-pointer items-center gap-0.5 rounded-corner border-0 bg-pane px-1 font-mono text-micro leading-none font-bold text-current shadow-card'>
        <Sign crossed={crossfade} />
        <span className={seconds * pps >= FRAME ? '' : 'sr-only'}>
          {crossfade ? `${length}s` : t`Mixed`}
        </span>
      </button>
    </span>
  )
}

/* Where two clips meet with no crossfade, a small button adds one — the same transition that the Inspector
   shows, put where it happens. It is only where a crossfade can be made. */
const SeamButton = ({
  at,
  pps,
  label,
  onAdd
}: {
  at: number
  pps: number
  label: string
  onAdd: () => void
}) => (
  <button
    type='button'
    aria-label={label}
    title={label}
    onPointerDown={(e) => {
      e.stopPropagation()
      onAdd()
    }}
    style={{ left: at * pps - 9 }}
    className='absolute top-1/2 z-10 grid size-4.5 -translate-y-1/2 cursor-pointer place-items-center rounded-full border border-line-strong bg-pane p-0 text-ink-3 opacity-70 shadow-card hover:border-accent hover:text-accent-ink hover:opacity-100 focus-visible:opacity-100'>
    <Sign crossed />
  </button>
)

const MenuButton = ({ children, onClick }: { children: string; onClick: () => void }) => (
  <button
    type='button'
    onClick={onClick}
    className='h-control-sm cursor-pointer rounded-corner border-0 bg-well px-3 text-body font-bold text-accent-ink hover:bg-accent-soft'>
    {children}
  </button>
)

/* What the band's button opens: the length of a crossfade and the way to take it off, for two clips; for
   two pieces of music, to mix them as they are or to crossfade them. */
const SeamMenu = ({
  overlap: { kind, id, at, seconds, crossfade },
  edit,
  ripple,
  pps,
  onChange,
  onClose
}: {
  overlap: Overlap
  edit: FilmEdit
  ripple: boolean
  pps: number
  onChange: (edit: FilmEdit) => void
  onClose: () => void
}) => {
  const clips = kind === 'clips'
  const piece = clips ? undefined : edit.music.find((one) => one.id === id)
  const length = clips ? seconds : piece?.fade
  const put = (next: FilmEdit) => {
    onChange(next)
    onClose()
  }
  return (
    <div
      role='dialog'
      aria-label={t`The transition`}
      data-seam={kind}
      onPointerDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        if (e.key !== 'Escape') return
        e.stopPropagation()
        onClose()
      }}
      style={{ left: Math.max(0, at * pps - 8) }}
      className={`absolute z-30 flex w-56 flex-col gap-2 rounded-corner border border-line bg-pane p-2.5 text-small text-ink shadow-float ${clips ? 'top-6.5' : 'bottom-6.5'}`}>
      {!clips && (
        <span className='text-ink-2'>
          {crossfade
            ? t`The two pieces are faded one into the other over what they share.`
            : t`The two pieces are heard together, each as loud as it is.`}
        </span>
      )}
      {length !== undefined && (
        <Slider
          label={t`Length of the crossfade`}
          value={length}
          min={FADE.least}
          max={clips ? fadeMost(edit, id) : Math.max(FADE.least, clipLength(piece!) / 2)}
          step={0.1}
          shown={`${length.toFixed(1)}s`}
          onChange={(value) =>
            onChange(clips ? setFade(edit, id, value, ripple) : setMusicFade(edit, id, value))
          }
        />
      )}
      {clips ? (
        <MenuButton onClick={() => put(setFade(edit, id, 0, ripple))}>
          {t`Take the crossfade off`}
        </MenuButton>
      ) : (
        <MenuButton onClick={() => put(toggleMusicFade(edit, id))}>
          {crossfade ? t`Mix them as they are` : t`Crossfade them`}
        </MenuButton>
      )}
    </div>
  )
}

export {
  Block,
  Edge,
  FadeHandle,
  Lane,
  MarkerFlag,
  MusicEnvelope,
  OverlapBand,
  Ramps,
  SeamButton,
  SeamMenu,
  StackedLane,
  Thumbs
}
