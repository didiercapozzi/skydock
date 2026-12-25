import { t } from '@lingui/core/macro'
import { speedOf } from '@skydock/scripts/client'
import type { EditClip, EditSource, ReframeKey } from '@skydock/scripts/client'
import type { FrameCrop, Rotation } from '@skydock/scripts'
import { useRef, useState } from 'react'
import { clockOf, SHORTEST } from '../helpers/filmTimeline'
import { pictureStyle } from '../helpers/shapes'
import { useFraming } from '../hooks/useFraming'
import { playOrPause } from '../hooks/usePlayer'
import { useSnapshots } from '../hooks/useSnapshots'
import { Go, Mini, Seg } from './buttons'
import { FrameCropper } from './frame-cropper'
import { ShapeChoices, TurnChoices } from './framing-choices'
import { Modal } from './modal'
import { ReframeView } from './reframe-view'
import { SnapshotPanel } from './snapshots'
import { getFileUrl, getThumbUrl } from './utils'
import { VideoCropper } from './video-cropper'

const SPEEDS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4]

const STAGE_REM = 24

const FILM_ASPECT = 16 / 9

type Placed = {
  start: number
  end: number
  speed: number
  frame: FrameCrop | null
  rotation: Rotation
  reframe?: ReframeKey[]
}

const SpeedSelect = ({ value, onChange }: { value: number; onChange: (speed: number) => void }) => (
  <select
    aria-label={t`Speed`}
    value={value}
    onChange={(e) => onChange(Number(e.target.value))}
    className='h-7 rounded-corner border border-line-strong bg-pane px-1.5 text-small text-ink-2'>
    {SPEEDS.map((one) => (
      <option
        key={one}
        value={one}>
        {one === 1 ? t`Normal` : `${one}×`}
      </option>
    ))}
  </select>
)

const FilmPart = ({
  clip,
  source,
  onPlace,
  onRemove,
  onClose
}: {
  clip: EditClip
  source: EditSource
  onPlace: (placed: Placed) => void
  onRemove: () => void
  onClose: () => void
}) => {
  const [{ reframe: keys, ...part }, setPart] = useState<Required<Placed>>({
    start: clip.start,
    end: clip.end,
    speed: speedOf(clip),
    frame: clip.frame ?? null,
    rotation: clip.rotation ?? 0,
    reframe: clip.reframe?.keys ?? []
  })
  const { start, end, speed, rotation } = part
  const [at, setAt] = useState(clip.start)
  const [zoom, setZoom] = useState(1)
  const [tab, setTab] = useState<'cut' | 'frame' | 'turn' | 'reframe'>('cut')
  const [size, setSize] = useState({ width: 16, height: 9 })
  const video = useRef<HTMLVideoElement>(null)

  const edit = (change: Partial<Placed>) => setPart((now) => ({ ...now, ...change }))
  const crop = (next: FrameCrop | null) => edit({ frame: next })
  const { choose, cut, ratio, shape, turn, turned } = useFraming({
    size,
    frame: part.frame,
    rotation,
    onFrame: crop,
    onRotate: (next) => edit({ rotation: next })
  })
  const reframing = tab === 'reframe'
  const snaps = useSnapshots({
    keys,
    onKeys: (reframe) => edit({ reframe }),
    at,
    listening: reframing,
    follow: clip.follow
  })
  const lasts = clockOf((end - start) / speed)
  const tooShort = end - start < SHORTEST
  const aspect = reframing ? FILM_ASPECT : turned.width / turned.height

  const seek = (seconds: number) => {
    snaps.forget()
    setAt(seconds)
    if (video.current) video.current.currentTime = seconds
  }
  const place = () => {
    if (!tooShort) onPlace({ ...part, frame: cut, ...(keys.length > 0 && { reframe: keys }) })
  }

  return (
    <Modal
      label={t`Choose the part of ${clip.name}`}
      title={t`Choose the part`}
      sub={t`Drag the ends of the part over what the film shows, or press Start here and End here while it plays.`}
      full={880}
      onClose={onClose}
      footer={
        <>
          <Mini onClick={onRemove}>{t`Remove the clip`}</Mini>
          <span className='flex-1' />
          <Mini onClick={onClose}>{t`Cancel`}</Mini>
          <Go
            disabled={tooShort}
            onClick={place}>
            {t`Use this part`}
          </Go>
        </>
      }>
      <div className='flex min-h-0 flex-col gap-4 overflow-auto p-5'>
        <div
          style={{ aspectRatio: aspect, width: `min(100%, ${STAGE_REM * aspect}rem)` }}
          className='relative mx-auto shrink-0 overflow-hidden rounded-corner bg-stage'>
          <video
            ref={video}
            src={getFileUrl(source.play)}
            controls={!reframing}
            playsInline
            preload='auto'
            onLoadedMetadata={({ currentTarget: { videoWidth, videoHeight } }) => {
              if (videoWidth) setSize({ width: videoWidth, height: videoHeight })
              seek(start)
            }}
            onTimeUpdate={(e) => setAt(e.currentTarget.currentTime)}
            style={pictureStyle(size, rotation)}
            className={`absolute top-1/2 left-1/2 max-h-none max-w-none rounded-corner ${reframing ? 'invisible' : ''}`}
          />
          {reframing && (
            <ReframeView
              video={video}
              look={snaps.look}
              lookAt={snaps.lookAt}
              aspect={FILM_ASPECT}
              onLook={(yaw, pitch) => snaps.aim({ yaw, pitch })}
              onZoom={(fov) => snaps.aim({ fov })}
              className='absolute inset-0 h-full w-full'
            />
          )}
          {cut && (
            <FrameCropper
              crop={cut}
              ratio={ratio}
              frame={turned}
              onChange={crop}
            />
          )}
        </div>
        <Seg
          label={t`What to change`}
          wide
          value={tab}
          options={[
            ['cut', t`Cut`],
            ['frame', t`Frame`],
            ['turn', t`Turn`],
            ['reframe', t`360°`]
          ]}
          onPick={setTab}
        />
        {(tab === 'cut' || reframing) && (
          <>
            <VideoCropper
              duration={source.seconds}
              currentTime={at}
              cropStart={start}
              cropEnd={end}
              zoom={zoom}
              moments={Object.fromEntries(source.marks.map((mark) => [mark.which, mark.at]))}
              snapshots={keys.map((one) => one.at)}
              follow={clip.follow}
              snapshotAt={snaps.here?.at ?? null}
              onSnapshot={seek}
              onSnapshotMove={(from, to) => {
                snaps.move(from, to)
                seek(to)
              }}
              thumbSrc={(seconds) => getThumbUrl(source.play, seconds, 160)}
              onSeek={seek}
              onCropChange={({ cropStart, cropEnd }) =>
                edit({ start: cropStart ?? 0, end: cropEnd ?? source.seconds })
              }
              onApply={({ cropEnd }) => cropEnd !== null && place()}
              onZoomChange={setZoom}
            />
            {tab === 'cut' && (
              <div className='flex flex-wrap items-center gap-3 text-body text-ink-2'>
                <label className='flex items-center gap-2'>
                  {t`Speed`}
                  <SpeedSelect
                    value={speed}
                    onChange={(next) => edit({ speed: next })}
                  />
                </label>
                <span className='tabular-nums'>
                  {clockOf(start)} – {clockOf(end)} · {t`lasts ${lasts}`}
                </span>
              </div>
            )}
          </>
        )}
        {tab === 'frame' && (
          <ShapeChoices
            shape={shape}
            onChoose={choose}
          />
        )}
        {reframing && (
          <SnapshotPanel
            snaps={snaps}
            at={at}
            from={start}
            to={end}
            onPlay={() => playOrPause(video.current)}
            onSeek={seek}
          />
        )}
        {tab === 'turn' && (
          <TurnChoices
            rotation={rotation}
            onTurn={turn}
          />
        )}
      </div>
    </Modal>
  )
}

export { FilmPart, SpeedSelect }
export type { Placed }
