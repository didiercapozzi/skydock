import { t } from '@lingui/core/macro'
import { cutFrom, jumpTrim } from '@skydock/scripts/client'
import type { JumpMoments, ManifestFile, Moment, ProxyFact } from '@skydock/scripts'
import { endingAt, startingAt } from '../helpers/trim'
import type { Crop } from '../helpers/trim'
import { shownRange } from '../helpers/zoomView'
import type { Slid } from '../helpers/zoomView'
import type { useJumpTrack } from '../hooks/useJumpTrack'
import type { Follow, Snapshots } from '../hooks/useSnapshots'
import { useStateOf } from '../hooks/useStateOf'
import { Mini } from './buttons'
import { Icon } from './icons'
import type { IconName } from './icons'
import { JumpGraph } from './jump-graph'
import { Spacer } from './modal'
import { getThumbUrl } from './utils'
import { VideoCropper } from './video-cropper'

const STEP = 10

const StepButton = ({
  name,
  icon,
  disabled,
  onClick
}: {
  name: string
  icon: IconName
  disabled: boolean
  onClick: () => void
}) => (
  <button
    type='button'
    aria-label={name}
    title={name}
    disabled={disabled}
    onClick={onClick}
    className='grid h-control-sm w-control-sm flex-none place-items-center rounded-corner bg-well text-ink hover:bg-line disabled:opacity-40'>
    <Icon
      name={icon}
      size={14}
    />
  </button>
)

const PreviewTimeline = ({
  file,
  proxy,
  montage,
  marks,
  track,
  crop,
  currentTime,
  duration,
  snaps,
  follow,
  locked,
  onSeek,
  onSnapshot,
  onCropChange,
  onMomentChange,
  onMomentDrop
}: {
  file: ManifestFile
  proxy?: ProxyFact
  montage: boolean
  marks: JumpMoments | null | undefined
  track: ReturnType<typeof useJumpTrack>
  crop: Crop
  currentTime: number
  duration: number
  snaps: Snapshots
  follow: Follow | null
  locked: boolean
  onSeek: (time: number) => void
  onSnapshot: (time: number) => void
  onCropChange: (crop: Crop) => void
  onMomentChange?: (which: Moment, seconds: number) => void
  onMomentDrop?: (which: Moment, seconds: number) => void
}) => {
  const [zoom, setZoom] = useStateOf(file.id, 1)
  const [slid, setSlid] = useStateOf<Slid | null>(file.id, null)
  const slide = (offset: number) => setSlid({ offset, at: currentTime })
  const { moments } = file
  const joined = track.track !== null
  const known = duration > 0

  const measured = (change?: (which: Moment, seconds: number) => void) =>
    change && !locked && moments
      ? (which: Moment, seconds: number) =>
          change(
            which,
            which === 'exit' ? seconds + moments.exit - cutFrom(moments, montage) : seconds
          )
      : undefined

  return (
    <>
      <div className='flex flex-wrap items-center gap-2'>
        <StepButton
          name={t`Back ten seconds`}
          icon='rewind'
          disabled={!known}
          onClick={() => onSeek(Math.max(0, currentTime - STEP))}
        />
        <StepButton
          name={t`Forward ten seconds`}
          icon='forward'
          disabled={!known}
          onClick={() => onSeek(Math.min(duration, currentTime + STEP))}
        />
        {!locked && (
          <>
            <span className='mx-1 h-mark w-px bg-line' />
            <Mini
              title={t`Start the clip at the playhead`}
              disabled={!known}
              onClick={() => onCropChange(startingAt(currentTime, crop, duration))}>
              {t`Start here`}
            </Mini>
            <Mini
              title={t`End the clip at the playhead`}
              disabled={!known}
              onClick={() => onCropChange(endingAt(currentTime, crop, duration))}>
              {t`End here`}
            </Mini>
            {moments && (
              <button
                type='button'
                title={t`From the exit to a few seconds after the landing`}
                onClick={() => onCropChange(jumpTrim(moments, montage, crop.cropEnd, duration))}
                className='inline-flex h-control-sm items-center gap-1.5 rounded-corner bg-accent-soft px-3 text-small font-medium text-accent-ink hover:brightness-95'>
                <Icon
                  name='scissors'
                  size={14}
                />
                {t`Trim to the jump`}
              </button>
            )}
          </>
        )}
        <Spacer />
        <span className='text-micro text-ink-3'>
          {t`Scroll on the timeline to zoom · the graph follows`}
        </span>
        <span className='font-mono text-micro text-ink-2'>{zoom.toFixed(1)}x</span>
      </div>
      <div className='no-drag flex flex-col'>
        <VideoCropper
          {...crop}
          compact
          joined={joined}
          readOnly={locked}
          duration={duration}
          currentTime={currentTime}
          zoom={zoom}
          slid={slid}
          thumbSrc={(seek) => getThumbUrl(proxy?.play ?? file.path, seek)}
          moments={marks}
          snapshots={snaps.keys.map(({ at }) => at)}
          snapshotAt={snaps.here?.at ?? null}
          follow={follow}
          onSeek={onSeek}
          onCropChange={onCropChange}
          onZoomChange={setZoom}
          onSlide={setSlid}
          onSnapshot={onSnapshot}
          onSnapshotMove={
            locked
              ? undefined
              : (from, to) => {
                  snaps.move(from, to)
                  onSnapshot(to)
                }
          }
          onMomentChange={measured(onMomentChange)}
          onMomentDrop={measured(onMomentDrop)}
        />
        <JumpGraph
          track={track.track}
          waiting={track.waiting}
          joined={joined}
          moments={marks}
          currentTime={currentTime}
          duration={duration}
          view={shownRange({ duration, zoom, slid, at: currentTime })}
          onSeek={onSeek}
          onSlide={slide}
          onZoom={(next, offset) => {
            slide(offset)
            setZoom(next)
          }}
        />
      </div>
    </>
  )
}

export { PreviewTimeline }
