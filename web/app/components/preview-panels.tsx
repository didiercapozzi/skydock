import { t } from '@lingui/core/macro'
import { cropToPixels, isQuarterTurn, isWholeFrame, MOMENTS } from '@skydock/scripts/client'
import type { FrameCrop, JumpMoments, JumpTrack, Moment, Rotation } from '@skydock/scripts'
import { momentName } from '../helpers/moments'
import { estimatedSize, percent } from '../helpers/sizes'
import { isUncut, WHOLE_PICTURE } from '../helpers/shapes'
import type { Framing } from '../hooks/useFraming'
import { Mini } from './buttons'
import { statusName } from './file-status'
import type { ShownStatus } from './file-status'
import { ShapeChoices, TurnChoices } from './framing-choices'
import { Icon } from './icons'
import type { ManifestFile } from './types'
import { clock, dateLabel, formatSize, hhmm } from './utils'

const DOT: Record<Moment, string> = {
  exit: 'bg-sky-600',
  opening: 'bg-amber-600',
  canopy: 'bg-emerald-600',
  landing: 'bg-slate-500'
}

const SOFT_FROM = 1.6

const Part = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <section className='flex flex-col gap-2 px-5 py-3'>
    <h5 className='m-0 eyebrow'>{title}</h5>
    {children}
  </section>
)

const Note = ({ children }: { children: React.ReactNode }) => (
  <div className='text-micro leading-prose text-ink-3'>{children}</div>
)

const V = ({ children }: { children: React.ReactNode }) => (
  <b className='font-medium text-ink-2'>{children}</b>
)

const Press = ({
  title,
  onClick,
  children
}: {
  title: string
  onClick: () => void
  children: React.ReactNode
}) => (
  <div className='self-start'>
    <Mini
      title={title}
      onClick={onClick}>
      {children}
    </Mini>
  </div>
)

const SizeAfter = ({ before, after }: { before: number; after: number }) =>
  Math.abs(after - before) < Math.max(1, before * 0.01) ? null : (
    <div className='flex items-center justify-between gap-2 rounded-corner bg-accent-soft px-2.5 py-2 text-small text-accent-ink'>
      <span>{t`Size after`}</span>
      <span className='font-mono tabular-nums'>
        {formatSize(before)} → <b className='font-semibold'>~{formatSize(after)}</b>
      </span>
    </div>
  )

const JumpPart = ({
  marks,
  onSeek,
  onReset,
  onRedo
}: {
  marks: JumpMoments | null | undefined
  onSeek: (time: number) => void
  onReset?: () => void
  onRedo?: () => void
}) => (
  <Part title={t`The jump`}>
    {marks === undefined && <Note>{t`The marks have not been found yet.`}</Note>}
    {marks === null && <Note>{t`No exit found — nothing to hang a cut on.`}</Note>}
    {marks && (
      <div className='flex flex-col gap-0.5'>
        {MOMENTS.map((which) => {
          const at = marks[which]
          const moment = momentName(which)
          return (
            at !== undefined && (
              <button
                key={which}
                type='button'
                onClick={() => onSeek(at)}
                title={t`Go to the ${moment}`}
                className='flex items-center gap-2.5 rounded-corner px-2.5 py-2 text-left text-body text-ink hover:bg-well'>
                <i
                  className={`size-2 flex-none rounded-full ${DOT[which]}`}
                  aria-hidden='true'
                />
                <span className='flex-1 font-medium first-letter:uppercase'>{moment}</span>
                <span className='font-mono text-ink-3 tabular-nums'>{clock(at)}</span>
                <span className='text-micro text-accent-ink'>{t`Go to`}</span>
              </button>
            )
          )
        })}
      </div>
    )}
    {onRedo && (
      <Press
        title={t`Development only: forget the marks, moved ones too, and find them again from the footage`}
        onClick={onRedo}>
        <Icon
          name='scan'
          size={14}
        />
        {t`Find the marks again`}
      </Press>
    )}
    {onReset && (
      <Press
        title={t`Put every mark back where the camera measured it`}
        onClick={onReset}>
        <Icon
          name='back'
          size={14}
        />
        {t`Back to the measured marks`}
      </Press>
    )}
  </Part>
)

const Ending = ({ name, at, tone }: { name: string; at: number; tone: string }) => (
  <div className={`flex flex-col gap-1 rounded-corner px-3.5 py-3 ${tone}`}>
    <Note>{name}</Note>{' '}
    <span className='font-mono text-heading leading-none font-medium tracking-title tabular-nums'>
      {clock(at)}
    </span>
  </div>
)

const TrimPart = ({
  size,
  from,
  to,
  duration,
  kept,
  onJump
}: {
  size: number
  from: number
  to: number
  duration: number
  kept: number
  onJump: boolean
}) => (
  <Part title={t`Trim`}>
    <div className='grid grid-cols-2 gap-2'>
      <Ending
        name={t`Start`}
        at={from}
        tone='bg-tile-1'
      />
      <Ending
        name={t`End`}
        at={to}
        tone='bg-tile-2'
      />
    </div>
    <div className='flex flex-col gap-2.5 rounded-corner border border-line-2 px-3.5 py-3'>
      <div className='flex items-baseline justify-between'>
        <span className='text-body text-ink-2'>
          {t`Keeps`} <V>{clock(Math.max(0, to - from))}</V> {t`of`} {clock(duration)}
        </span>
        {duration > 0 && (
          <b className='font-mono text-body font-medium text-accent-ink'>{percent(kept)}</b>
        )}
      </div>
      <div className='h-1.5 overflow-hidden rounded-full bg-well'>
        <i
          className='block h-full rounded-full bg-accent'
          style={{ width: percent(duration > 0 ? kept : 0) }}
        />
      </div>
      <SizeAfter
        before={size}
        after={estimatedSize({ size, kept })}
      />
      <Note>
        {t`Trimming moves no pixels.`}{' '}
        {onJump && t`From the exit to a few seconds after the landing.`}
      </Note>
    </div>
  </Part>
)

const TurnPart = ({
  isVideo,
  rotation,
  locked,
  onTurn,
  onApplyToJump
}: {
  isVideo: boolean
  rotation: Rotation
  locked: boolean
  onTurn: (by: number) => void
  onApplyToJump?: () => void
}) => (
  <Part title={t`Turn`}>
    {!locked && (
      <TurnChoices
        rotation={rotation}
        byKey
        onTurn={onTurn}
      />
    )}
    <Note>
      {isQuarterTurn(rotation)
        ? t`For a camera mounted sideways or upside down — a quarter turn makes it portrait.`
        : t`For a camera mounted sideways or upside down.`}
    </Note>
    {!locked && rotation !== 0 && onApplyToJump && (
      <Press
        title={
          isVideo
            ? t`Turn every clip in this jump the same way — a camera on its side is on its side for the whole jump`
            : t`Turn every photo in this jump the same way — a camera on its side is on its side for the whole jump`
        }
        onClick={onApplyToJump}>
        {isVideo ? t`Give to every clip in the jump` : t`Give to every photo in the jump`}
      </Press>
    )}
  </Part>
)

const FramePart = ({
  size,
  kept,
  frame,
  framing: { choose, cut, shape, turned },
  locked,
  onFrame,
  onApplyToJump
}: {
  size: number
  kept: number
  frame: FrameCrop | null
  framing: Framing
  locked: boolean
  onFrame: (frame: FrameCrop | null) => void
  onApplyToJump?: () => void
}) => {
  const upright = turned.height > turned.width
  const filled = frame?.fill === 'blur'
  const box = cut && cropToPixels(cut, turned.width, turned.height)
  const stretch = box ? turned.width / box.width : 1
  const times = stretch.toFixed(1)
  const fillSides = () => {
    const next: FrameCrop = { ...(frame ?? WHOLE_PICTURE), fill: filled ? undefined : 'blur' }
    onFrame(filled && isUncut(next) ? null : next)
  }
  return (
    <Part title={t`Frame`}>
      {!locked && (
        <ShapeChoices
          shape={shape}
          onChoose={choose}
        />
      )}
      {!locked && cut && onApplyToJump && (
        <Press
          title={t`Give every other clip in this jump the same rectangle — a badly mounted camera is badly mounted for the whole jump`}
          onClick={onApplyToJump}>
          {t`Give to every clip in the jump`}
        </Press>
      )}
      {!locked && (
        <button
          type='button'
          aria-pressed={filled}
          disabled={!upright}
          title={t`Delivered as a landscape clip: the picture in the middle, the sides filled with it blurred — nothing cut away`}
          onClick={fillSides}
          className='flex items-center gap-2.5 self-start text-body text-ink disabled:opacity-55'>
          <span
            className={`relative h-mark w-control-sm flex-none rounded-full transition-colors after:absolute after:top-0.5 after:left-0.5 after:h-3.5 after:w-3.5 after:rounded-full after:bg-white after:shadow-chip after:transition-transform ${
              filled ? 'bg-accent after:translate-x-3' : 'bg-line'
            }`}
          />
          {t`Landscape, blurred sides`}
        </button>
      )}
      {!locked && !upright && (
        <Note>{t`Only for a clip that stands upright. This one is landscape.`}</Note>
      )}
      <Note>
        {cut
          ? t`Drag the rectangle to move it, a corner to resize. What is dimmed is cut away.`
          : t`Cut a mount or a finger out of the corner. Same keeps the shape the clip already has.`}
      </Note>
      {cut && box && (
        <>
          <Note>
            {t`Keeps`} <V>{percent(cut.width)}</V> {t`across`} · <V>{percent(cut.height)}</V>{' '}
            {t`down`} · <V>{percent(cut.width * cut.height)}</V> {t`of the picture`}
          </Note>
          <SizeAfter
            before={size}
            after={estimatedSize({ size, kept, frame: cut })}
          />
          <div className='font-mono text-micro text-ink-3'>
            {`${box.width}×${box.height} → ${turned.width}×${turned.height}`}
            {stretch > SOFT_FROM && ` · ${t`${times}× upscale, will look soft`}`}
          </div>
        </>
      )}
    </Part>
  )
}

const FileParts = ({
  file,
  status,
  sizeAfter,
  duration,
  force = []
}: {
  file: ManifestFile
  status?: ShownStatus
  sizeAfter: string
  duration: number
  force?: JumpTrack['force']
}) => {
  const shot = `${dateLabel(file.mtime)} ${hhmm(file.mtime)}`
  const felt = force.length > 0
  const facts = [
    { name: t`Shot`, value: shot },
    { name: t`Size now`, value: formatSize(file.size) },
    { name: t`Size after processing`, value: sizeAfter },
    { name: t`Felt, least`, value: felt && `${Math.min(...force).toFixed(2)} g` },
    { name: t`Felt, most`, value: felt && `${Math.max(...force).toFixed(2)} g` },
    { name: t`State`, value: status && statusName(status) }
  ]
  const trimmedFrom = clock(file.cropStart ?? 0)
  const trimmedTo = clock(file.cropEnd ?? duration)
  const turnedBy = file.rotation
  const done = [
    (file.cropStart != null || file.cropEnd != null) &&
      t`Trimmed to ${trimmedFrom} – ${trimmedTo}.`,
    !isWholeFrame(file.frame) && t`Framed.`,
    turnedBy && t`Turned ${turnedBy}°.`,
    file.reframe?.keys.length && t`Camera snapshots kept.`
  ].filter(Boolean)
  return (
    <>
      <Part title={t`The file`}>
        <div className='flex flex-col'>
          {facts.map(
            ({ name, value }) =>
              value && (
                <div
                  key={name}
                  className='flex items-baseline justify-between gap-3 border-b border-line-2 py-2.5 text-body last:border-b-0'>
                  <span className='text-ink-3'>{name}</span>
                  <span className='font-mono text-ink tabular-nums'>{value}</span>
                </div>
              )
          )}
        </div>
      </Part>
      <Part title={t`On the file now`}>
        <Note>
          {done.length > 0
            ? [...done, t`Applied the next time this file is processed.`].join(' ')
            : t`Not trimmed, framed or turned — the file goes out as shot.`}{' '}
          {t`Solid is saved, dashed is not yet.`}
        </Note>
      </Part>
    </>
  )
}

export { FileParts, FramePart, JumpPart, Part, TrimPart, TurnPart }
