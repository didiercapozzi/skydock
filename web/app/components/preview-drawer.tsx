import { t } from '@lingui/core/macro'
import { cutFrom, isWholeFrame, sameFrame } from '@skydock/scripts/client'
import type { ReframeKey } from '@skydock/scripts/client'
import type { FrameCrop, Moment, ProxyFact, Rotation } from '@skydock/scripts'
import { useEffect, useEffectEvent, useState } from 'react'
import { typingInField, withModifier } from '../helpers/keys'
import { WHOLE_PICTURE } from '../helpers/shapes'
import type { Size } from '../helpers/shapes'
import { sizeAfter } from '../helpers/sizes'
import { WHOLE } from '../helpers/trim'
import type { Crop } from '../helpers/trim'
import { useFollowing } from '../hooks/useFollowing'
import { useFraming } from '../hooks/useFraming'
import { useJumpTrack } from '../hooks/useJumpTrack'
import { usePlayer } from '../hooks/usePlayer'
import { useSnapshots } from '../hooks/useSnapshots'
import type { Follow } from '../hooks/useSnapshots'
import { Danger, Go, Key, Mini, Seg } from './buttons'
import { StatusChip } from './file-status'
import type { ShownStatus } from './file-status'
import { Icon } from './icons'
import type { IconName } from './icons'
import { Modal, Spacer } from './modal'
import { FileParts, FramePart, JumpPart, Part, TrimPart, TurnPart } from './preview-panels'
import { PreviewStage } from './preview-stage'
import { PreviewTimeline } from './preview-timeline'
import { canLookAround } from './reframe-view'
import { SnapshotPanel } from './snapshots'
import type { ManifestFile } from './types'
import { dateLabel, formatSize, getFileUrl, getPlaybackUrl, hhmm, isVideoFile } from './utils'
import { WindowControls } from './window-bar'

type Tab = 'view' | 'cut' | 'frame' | 'turn' | 'info'

type Way = 'close' | 'previous' | 'next'

const NO_SNAPSHOTS: ReframeKey[] = []

const isFlat360 = ({ width, height }: Size) =>
  Math.abs(width / height - 2) < 0.15 && canLookAround()

const IconButton = ({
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
    disabled={disabled}
    onClick={onClick}
    className='grid h-8 w-8 flex-none place-items-center rounded-corner text-ink-2 hover:bg-well hover:text-ink disabled:opacity-40'>
    <Icon
      name={icon}
      size={16}
    />
  </button>
)

const Ghost = ({
  label,
  title,
  onClick,
  children
}: {
  label?: string
  title: string
  onClick: () => void
  children: React.ReactNode
}) => (
  <button
    type='button'
    aria-label={label}
    title={title}
    onClick={onClick}
    className='inline-flex h-8 items-center gap-1.5 rounded-corner px-2.5 text-body font-semibold whitespace-nowrap text-ink hover:bg-well'>
    {children}
  </button>
)

const Divider = () => <span className='h-chip w-px flex-none bg-line' />

const Header = ({
  file,
  index,
  count,
  after,
  status,
  windowed,
  onLeave,
  onFullScreen,
  onPlayOutside
}: {
  file: ManifestFile
  index: number
  count: number
  after: string
  status?: ShownStatus
  windowed: boolean
  onLeave: (way: Way) => void
  onFullScreen: () => void
  onPlayOutside?: () => void
}) => {
  const isVideo = isVideoFile(file.filename)
  return (
    <div
      className={`flex flex-none flex-wrap items-center gap-2.5 border-b border-line-2 bg-pane px-5 py-3 ${windowed ? 'drag-region' : ''}`}>
      <IconButton
        name={t`Previous`}
        icon='previous'
        disabled={index === 0}
        onClick={() => onLeave('previous')}
      />
      <div className='flex min-w-0 flex-1 flex-col gap-0.75'>
        <h2 className='m-0 truncate font-display text-subhead leading-text font-medium tracking-display'>
          {file.filename}
        </h2>
        <span className='flex flex-wrap items-center gap-x-2 gap-y-1 text-small text-ink-3'>
          <span>
            {dateLabel(file.mtime)} · {hhmm(file.mtime)}
          </span>
          <span>·</span>
          <span className='font-mono text-ink-2'>
            {formatSize(file.size)}
            {after && (
              <>
                {' '}
                <span className='text-ink-3'>→</span>{' '}
                <b className='font-medium text-accent-ink'>{after}</b>
              </>
            )}
          </span>
          {status && <StatusChip status={status} />}
          <span>{t`${index + 1} of ${count}`}</span>
        </span>
      </div>
      <IconButton
        name={t`Next`}
        icon='next'
        disabled={index === count - 1}
        onClick={() => onLeave('next')}
      />
      <Divider />
      <Ghost
        label={t`⛶ Full screen`}
        title={
          isVideo
            ? t`See the clip full screen, at its own size (F)`
            : t`See the photo full screen, at its own size (F)`
        }
        onClick={onFullScreen}>
        <Icon
          name='fullScreen'
          size={14}
        />
        {t`Full screen`}
        <Key>F</Key>
      </Ghost>
      {onPlayOutside && (
        <Ghost
          title={
            isVideo
              ? t`Open the clip in this machine's own player — the file as it was shot, whatever the browser can decode`
              : t`Open the photo in this machine's own player — the file as it was shot, whatever the browser can decode`
          }
          onClick={onPlayOutside}>
          <Icon
            name='open'
            size={14}
          />
          {t`In the machine's player`}
        </Ghost>
      )}
      {windowed ? (
        <>
          <Divider />
          <WindowControls onClose={() => onLeave('close')} />
        </>
      ) : (
        <button
          type='button'
          tabIndex={-1}
          aria-hidden='true'
          title={t`Close (Esc)`}
          onClick={() => onLeave('close')}
          className='grid h-7 w-7 flex-none place-items-center rounded-corner text-ink-2 hover:bg-well hover:text-ink'>
          <Icon name='close' />
        </button>
      )}
    </div>
  )
}

const OnTheFile = ({ parts }: { parts: { name: string; saved: boolean; changed?: boolean }[] }) => (
  <>
    <span className='text-small text-ink-3'>{t`On the file now`}</span>
    <span className='flex gap-1'>
      {parts.map(({ name, saved, changed }) => (
        <span
          key={name}
          className={`rounded-corner px-1.5 text-micro font-semibold text-ink-2 ${
            changed ? 'border-dashed bg-transparent' : saved ? 'bg-well' : 'bg-well opacity-40'
          }`}>
          {name}
        </span>
      ))}
    </span>
    <span className='text-micro text-ink-3'>{t`Solid is saved, dashed is not yet.`}</span>
  </>
)

const LeaveQuestion = ({
  onStay,
  onDiscard,
  onSave
}: {
  onStay: () => void
  onDiscard: () => void
  onSave: () => void
}) => (
  <Modal
    label={t`Unsaved changes`}
    title={t`Save the changes to this file?`}
    onClose={onStay}
    footer={
      <>
        <Mini onClick={onStay}>{t`Keep editing`}</Mini>
        <Spacer />
        <Danger onClick={onDiscard}>{t`Discard`}</Danger>
        <Go onClick={onSave}>{t`Save`}</Go>
      </>
    }>
    <p className='m-0 text-body text-ink-2'>
      {t`The trim, frame or turn you set has not been saved yet.`}
    </p>
  </Modal>
)

const PreviewDrawer = ({
  windowed = false,
  files,
  index,
  status,
  proxy,
  cropStart,
  cropEnd,
  onCropChange,
  frame = null,
  onFrameChange,
  onFrameApplyToJump,
  rotation,
  onRotate,
  onRotationApplyToJump,
  currentTime,
  duration,
  onSeek,
  onTime,
  onDurationChange,
  snapshots = NO_SNAPSHOTS,
  onSnapshotsChange = () => {},
  follow = null,
  onFollowChange = () => {},
  onMomentChange,
  onMomentDrop,
  onMomentsReset,
  onMomentsRedo,
  onPlayOutside,
  onApply,
  onClose,
  onPrevious,
  onNext,
  locked,
  montage = false,
  note
}: Crop & {
  windowed?: boolean
  files: ManifestFile[]
  index: number
  status?: ShownStatus
  proxy?: ProxyFact
  onCropChange: (crop: Crop) => void
  frame?: FrameCrop | null
  onFrameChange: (frame: FrameCrop | null) => void
  onFrameApplyToJump?: () => void
  rotation: Rotation
  onRotate: (rotation: Rotation) => void
  onRotationApplyToJump?: () => void
  currentTime: number
  duration: number
  onSeek: (time: number) => void
  onTime?: (time: number) => void
  onDurationChange: (duration: number) => void
  snapshots?: ReframeKey[]
  onSnapshotsChange?: (keys: ReframeKey[]) => void
  follow?: Follow | null
  onFollowChange?: (follow: Follow | null) => void
  onMomentChange?: (which: Moment, seconds: number) => void
  onMomentDrop?: (which: Moment, seconds: number) => void
  onMomentsReset?: () => void
  onMomentsRedo?: () => void
  onPlayOutside?: () => void
  onApply: () => void | Promise<boolean>
  onClose: () => void
  onPrevious: () => void
  onNext: () => void
  locked?: string | null
  montage?: boolean
  note?: React.ReactNode
}) => {
  const [picked, setPicked] = useState<Tab | null>(null)
  const [leaving, setLeaving] = useState<Way | null>(null)

  const file = files[index]
  const { moments } = file
  const isVideo = isVideoFile(file.filename)
  const isLocked = Boolean(locked)
  const small = getPlaybackUrl(file, proxy)
  const track = useJumpTrack(isVideo ? file.path : null)
  const player = usePlayer({
    of: file.id,
    small,
    full: isVideo ? getFileUrl(file.path) : small,
    currentTime,
    onSeek,
    onTime,
    onDurationChange
  })
  const reframe = (next: FrameCrop | null) =>
    onFrameChange(frame?.fill === 'blur' ? { ...(next ?? WHOLE_PICTURE), fill: 'blur' } : next)
  const framing = useFraming({
    of: file.id,
    size: player.size,
    frame,
    rotation,
    onFrame: reframe,
    onRotate
  })

  const is360 = isVideo && isFlat360(player.size)
  const tabs = (
    [
      ['view', t`360°`, is360],
      ['cut', t`Cut`, isVideo],
      ['frame', t`Frame`, isVideo],
      ['turn', t`Turn`, true],
      ['info', t`Info`, true]
    ] as const
  ).filter(([, , offered]) => offered)
  const [tab] = tabs.find(([id]) => id === picked) ?? tabs[0]

  const snaps = useSnapshots({
    of: file.id,
    keys: snapshots,
    onKeys: onSnapshotsChange,
    at: currentTime,
    listening: tab === 'view' && !isLocked,
    follow
  })
  const goTo = (time: number) => {
    snaps.forget()
    player.seek(time)
  }
  const following = useFollowing({
    fileId: file.id,
    at: currentTime,
    snaps,
    follow,
    onFollowChange,
    seek: player.seek
  })

  const marks = moments && { ...moments, exit: cutFrom(moments, montage) }
  const crop = { cropStart, cropEnd }
  const from = cropStart ?? 0
  const to = cropEnd ?? duration
  const kept = duration > 0 ? Math.max(0, to - from) / duration : 1
  const after = sizeAfter({ ...file, ...crop, frame, rotation }, { kept, frame })
  const parts = {
    trim: {
      name: t`trim`,
      saved: file.cropStart != null || file.cropEnd != null,
      changed: cropStart !== (file.cropStart ?? null) || cropEnd !== (file.cropEnd ?? null)
    },
    frame: {
      name: t`frame`,
      saved: !isWholeFrame(file.frame),
      changed: !sameFrame(frame, file.frame)
    },
    turn: {
      name: t`turn`,
      saved: Boolean(file.rotation),
      changed: rotation !== (file.rotation ?? 0)
    },
    view: { name: t`360°`, saved: snapshots.length > 0 }
  }
  const changed = parts.trim.changed || parts.frame.changed || parts.turn.changed
  const anySaved = parts.trim.saved || parts.frame.saved || parts.turn.saved

  const go = { close: onClose, previous: onPrevious, next: onNext }
  const leave = (way: Way) => (changed ? setLeaving(way) : go[way]())
  const saveThen = async (way: Way) => {
    setLeaving(null)
    if ((await onApply()) !== false) go[way]()
  }
  const discard = (way: Way) => {
    setLeaving(null)
    go[way]()
  }
  const reset = () => {
    framing.forget()
    onCropChange(WHOLE)
    onFrameChange(null)
    onRotate(0)
  }

  const onKey = useEffectEvent((e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      if (leaving) setLeaving(null)
      else if (player.big) player.leaveBig()
      else leave('close')
    }
    if (leaving || typingInField(e) || withModifier(e)) return
    const key = e.key.toLowerCase()
    if (key === 'f') (player.big ? player.leaveBig : player.showBig)()
    else if (key === 'r' && !isLocked) framing.turn(90)
    else if (key === ' ' && isVideo) player.toggle()
    else return
    e.preventDefault()
  })
  useEffect(() => {
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  return (
    <div
      onClick={(e) => e.target === e.currentTarget && leave('close')}
      className={
        windowed ? 'flex min-h-0 flex-1' : 'fixed inset-0 z-40 grid place-items-center bg-scrim p-4'
      }>
      <div
        data-preview-drawer='true'
        role='dialog'
        aria-modal='true'
        aria-label={t`Preview`}
        className={`relative flex flex-col overflow-hidden rounded-corner bg-pane text-ink shadow-float ${
          windowed
            ? 'drag-region h-full w-full rounded-none'
            : 'h-[92vh] max-h-full w-[min(1360px,94vw)]'
        }`}>
        <Header
          file={file}
          index={index}
          count={files.length}
          after={after}
          status={status}
          windowed={windowed}
          onLeave={leave}
          onFullScreen={player.showBig}
          onPlayOutside={onPlayOutside}
        />

        <div className='grid min-h-0 flex-1 grid-cols-1 overflow-auto sm:grid-cols-[minmax(0,1fr)_372px] sm:overflow-hidden'>
          <div className='flex min-h-0 min-w-0 flex-col gap-3 px-6 pt-4.5 pb-3 sm:overflow-y-auto'>
            <PreviewStage
              name={file.filename}
              isVideo={isVideo}
              is360={is360}
              proxy={proxy}
              moments={marks}
              currentTime={currentTime}
              duration={duration}
              rotation={rotation}
              player={player}
              framing={framing}
              snaps={snaps}
              following={following}
              onFrame={isLocked ? undefined : reframe}
            />
            {isVideo && (
              <PreviewTimeline
                file={file}
                proxy={proxy}
                montage={montage}
                marks={marks}
                track={track}
                crop={crop}
                currentTime={currentTime}
                duration={duration}
                snaps={snaps}
                follow={follow}
                locked={isLocked}
                onSeek={player.seek}
                onSnapshot={goTo}
                onCropChange={onCropChange}
                onMomentChange={onMomentChange}
                onMomentDrop={onMomentDrop}
              />
            )}
          </div>

          <div className='flex min-w-0 flex-col border-line-2 max-sm:border-t sm:overflow-y-auto sm:border-l'>
            <div className='flex-none px-5 pt-4'>
              <Seg<Tab>
                wide
                label={t`What to change`}
                value={tab}
                options={tabs.map(([id, name]) => [id, name])}
                onPick={setPicked}
              />
            </div>
            {tab === 'view' && (
              <Part title={t`Snapshots`}>
                <SnapshotPanel
                  snaps={snaps}
                  following={following}
                  at={currentTime}
                  from={0}
                  to={duration}
                  locked={isLocked}
                  onPlay={player.toggle}
                  onSeek={goTo}
                />
              </Part>
            )}
            {tab === 'cut' && (
              <>
                {(moments !== undefined || import.meta.env.DEV) && (
                  <JumpPart
                    marks={marks}
                    onSeek={player.seek}
                    onReset={file.foundMoments && !isLocked ? onMomentsReset : undefined}
                    onRedo={import.meta.env.DEV ? onMomentsRedo : undefined}
                  />
                )}
                <TrimPart
                  size={file.size}
                  from={from}
                  to={to}
                  duration={duration}
                  kept={kept}
                  onJump={Boolean(moments)}
                />
              </>
            )}
            {tab === 'frame' && (
              <FramePart
                size={file.size}
                kept={kept}
                frame={frame}
                framing={framing}
                locked={isLocked}
                onFrame={onFrameChange}
                onApplyToJump={onFrameApplyToJump}
              />
            )}
            {tab === 'turn' && (
              <TurnPart
                isVideo={isVideo}
                rotation={rotation}
                locked={isLocked}
                onTurn={framing.turn}
                onApplyToJump={onRotationApplyToJump}
              />
            )}
            {tab === 'info' && (
              <FileParts
                file={file}
                status={status}
                sizeAfter={after}
                duration={duration}
                force={track.track?.force}
              />
            )}
          </div>
        </div>

        {note && <div className='flex-none bg-pane px-5 pb-3'>{note}</div>}
        <div className='flex flex-none flex-wrap items-center gap-2.5 border-t border-line-2 bg-pane px-5 py-3'>
          {locked ? (
            <span className='inline-flex items-center gap-1.5 text-micro text-ink-2'>
              <Icon
                name='lock'
                size={13}
              />
              {locked}
            </span>
          ) : (
            <OnTheFile
              parts={[
                ...(isVideo ? [parts.trim, parts.frame] : []),
                parts.turn,
                ...(is360 || parts.view.saved ? [parts.view] : [])
              ]}
            />
          )}
          <Spacer />
          {!locked && changed && (
            <span className='text-small font-semibold text-local'>{t`Unsaved changes`}</span>
          )}
          {!locked && (
            <button
              type='button'
              aria-label={t`Reset trim, frame and turn`}
              disabled={!anySaved && !changed}
              onClick={reset}
              className='h-8 rounded-corner px-3 text-body font-medium text-ink-2 hover:bg-well hover:text-ink disabled:text-ink-3 disabled:hover:bg-transparent'>
              {t`Reset`}
            </button>
          )}
          <Mini onClick={() => leave('close')}>{t`Cancel`}</Mini>
          {!locked && (
            <Go
              disabled={!changed}
              onClick={() => void saveThen('close')}>
              {t`Save`}
            </Go>
          )}
        </div>
        {leaving && (
          <LeaveQuestion
            onStay={() => setLeaving(null)}
            onDiscard={() => discard(leaving)}
            onSave={() => void saveThen(leaving)}
          />
        )}
      </div>
    </div>
  )
}

export { PreviewDrawer }
