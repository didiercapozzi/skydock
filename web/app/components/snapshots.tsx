import { t } from '@lingui/core/macro'
import { clockOf } from '../helpers/filmTimeline'
import type { Following } from '../hooks/useFollowing'
import type { Snapshots } from '../hooks/useSnapshots'
import { Go, Mini } from './buttons'

const Slider = ({
  label,
  ...input
}: {
  label: string
  min: number
  max: number
  step?: number
  value: number
  onChange: (value: number) => void
}) => (
  <label className='flex items-center gap-3'>
    {label}
    <input
      type='range'
      {...input}
      onChange={(e) => input.onChange(Number(e.target.value))}
      className='min-w-48 flex-1'
    />
  </label>
)

const FollowControls = ({
  at,
  following: { choosing, tracking, said, follow, choose, pause, stop, endHere, remove }
}: {
  at: number
  following: Following
}) => (
  <div className='flex flex-col gap-2'>
    <div className='flex flex-wrap items-center gap-3'>
      {tracking ? (
        <>
          <Go onClick={stop}>{t`Stop following`}</Go>
          <Mini
            title={t`Pause or carry on the following (Enter)`}
            pressed={tracking.paused}
            onClick={pause}>
            {tracking.paused ? t`Carry on following` : t`Pause following`}
          </Mini>
        </>
      ) : (
        <Mini
          pressed={choosing}
          onClick={choose}>
          {t`Follow a part`}
        </Mini>
      )}
      {follow && !tracking && (
        <>
          <Mini
            disabled={at <= follow.start || at > follow.end}
            onClick={endHere}>
            {t`End the follow here`}
          </Mini>
          <Mini onClick={remove}>{t`Delete the follow`}</Mini>
        </>
      )}
    </div>
    {choosing && <p>{t`Drag a box around the part to follow, in the picture.`}</p>}
    {tracking && (
      <p>
        {tracking.paused
          ? t`Paused — press Enter to carry on, or Stop following to end it here.`
          : t`Following… press Enter to pause, or Stop following to end it where the picture is.`}
      </p>
    )}
    {said && <p>{said}</p>}
  </div>
)

const SnapshotPanel = ({
  snaps: { keys, look, here, draft, aim, snap, remove, clear },
  at,
  from,
  to,
  locked = false,
  onPlay,
  onSeek,
  following
}: {
  following?: Following
  snaps: Snapshots
  at: number
  from: number
  to: number
  locked?: boolean
  onPlay: () => void
  onSeek: (seconds: number) => void
}) => (
  <div className='flex flex-col gap-3 text-body text-ink-2'>
    {!locked && (
      <p>{t`Drag the picture to look around and use the wheel to zoom, then press Add a snapshot to keep this view at this moment. Between two snapshots the camera glides from one to the other. Q and E tilt the view.`}</p>
    )}
    <div className='flex flex-wrap items-center gap-3'>
      <Mini onClick={onPlay}>{t`Play / Pause`}</Mini>
      <input
        type='range'
        aria-label={t`Moment`}
        min={from}
        max={to}
        step={0.04}
        value={Math.min(to, Math.max(from, at))}
        onChange={(e) => onSeek(Number(e.target.value))}
        className='min-w-48 flex-1'
      />
      <span className='tabular-nums'>{clockOf(at)}</span>
    </div>
    <Slider
      label={t`Tilt`}
      min={-180}
      max={180}
      value={look.roll}
      onChange={(roll) => aim({ roll })}
    />
    <Slider
      label={t`Zoom`}
      min={20}
      max={150}
      value={170 - look.fov}
      onChange={(zoom) => aim({ fov: 170 - zoom })}
    />
    {!locked && (
      <div className='flex flex-wrap items-center gap-3'>
        <Go
          title={t`Add a snapshot (S)`}
          disabled={here !== undefined && draft === null}
          onClick={snap}>
          {here ? t`Update the snapshot here` : t`Add a snapshot`}
        </Go>
        <Mini
          disabled={keys.length === 0}
          onClick={clear}>
          {t`Back to the flat picture`}
        </Mini>
      </div>
    )}
    {!locked && following && (
      <FollowControls
        at={at}
        following={following}
      />
    )}
    <ul
      aria-label={t`Snapshots`}
      className='flex flex-col gap-1'>
      {[...keys]
        .sort((a, b) => a.at - b.at)
        .map((one) => (
          <li
            key={one.at}
            className='flex flex-wrap items-center gap-3 rounded-corner bg-well px-3 py-1.5'>
            <span className='w-14 font-medium tabular-nums'>{clockOf(one.at)}</span>
            <span className='flex-1 text-small tabular-nums'>
              {[one.yaw, one.pitch, one.roll, one.fov]
                .map((degrees) => `${Math.round(degrees)}°`)
                .join(' · ')}
            </span>
            <Mini
              label={t`Go to the snapshot at ${clockOf(one.at)}`}
              onClick={() => onSeek(one.at)}>
              {t`Go to`}
            </Mini>
            {!locked && (
              <Mini
                label={t`Remove the snapshot at ${clockOf(one.at)}`}
                onClick={() => remove(one)}>
                {t`Remove`}
              </Mini>
            )}
          </li>
        ))}
    </ul>
  </div>
)

export { SnapshotPanel }
