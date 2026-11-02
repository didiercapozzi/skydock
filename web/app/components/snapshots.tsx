import { t } from '@lingui/core/macro'
import { cameraAt } from '@skydock/scripts/client'
import type { ReframeKey } from '@skydock/scripts/client'
import { useEffect, useEffectEvent, useState } from 'react'
import { clockOf } from '../helpers/filmTimeline'
import { Go, Mini } from './buttons'
import type { Look } from './reframe-view'

const CAMERA: Look = { yaw: 0, pitch: 0, roll: 0, fov: 90 }

const SAME_KEY = 0.25

const TILT_STEP = 2

const useSnapshots = (
  keys: ReframeKey[],
  setKeys: (keys: ReframeKey[]) => void,
  at: number,
  listening: boolean
) => {
  const [held, setDraft] = useState<{ at: number; look: Look } | null>(null)
  const draft = held?.at === at ? held.look : null
  const look = draft ?? (keys.length > 0 ? cameraAt(keys, at) : CAMERA)
  const here = keys.find((one) => Math.abs(one.at - at) <= SAME_KEY / 2)

  const lookAt = (seconds: number, paused: boolean) =>
    draft && paused ? draft : keys.length > 0 ? cameraAt(keys, seconds) : look

  const tilt = (by: number) => aim({ roll: ((((look.roll + by + 180) % 360) + 360) % 360) - 180 })

  const move = (from: number, to: number) =>
    setKeys([
      ...keys.filter((one) => one.at !== from && Math.abs(one.at - to) > SAME_KEY / 2),
      ...keys.filter((one) => one.at === from).map((one) => ({ ...one, at: to }))
    ])

  const aim = (change: Partial<Look>) => setDraft({ at, look: { ...look, ...change } })

  const snap = () => {
    setKeys([...keys.filter((one) => one !== here), { at: here?.at ?? at, ...look }])
    setDraft(null)
  }

  const remove = (one: ReframeKey) => setKeys(keys.filter((other) => other !== one))

  const snapOnKey = useEffectEvent((e: KeyboardEvent) => {
    const typing =
      e.target instanceof HTMLElement &&
      e.target.matches('textarea, select, input:not([type=range])')
    if (e.ctrlKey || e.metaKey || e.altKey || typing) return
    if (e.key.toLowerCase() === 'q') {
      e.preventDefault()
      tilt(-TILT_STEP)
    } else if (e.key.toLowerCase() === 'e') {
      e.preventDefault()
      tilt(TILT_STEP)
    } else if (e.key.toLowerCase() === 's') {
      e.preventDefault()
      if (here === undefined || draft !== null) snap()
    } else if ((e.key === 'Delete' || e.key === 'Backspace') && here) {
      e.preventDefault()
      remove(here)
    }
  })

  useEffect(() => {
    if (!listening) return
    window.addEventListener('keydown', snapOnKey)
    return () => window.removeEventListener('keydown', snapOnKey)
  }, [listening])

  return {
    keys,
    look,
    lookAt,
    here,
    draft,
    aim,
    move,
    snap,
    forget: () => setDraft(null),
    remove,
    clear: () => {
      setKeys([])
      setDraft(null)
    }
  }
}

type Snapshots = ReturnType<typeof useSnapshots>

const SnapshotPanel = ({
  snaps,
  at,
  from,
  to,
  video,
  onSeek
}: {
  snaps: Snapshots
  at: number
  from: number
  to: number
  video: React.RefObject<HTMLVideoElement | null>
  onSeek: (seconds: number) => void
}) => {
  const { keys, look, here, draft, aim, snap, remove, clear } = snaps
  return (
    <div className='flex flex-col gap-3 text-body text-ink-2'>
      <p>{t`Drag the picture to look around and use the wheel to zoom, then press Add a snapshot to keep this view at this moment. Between two snapshots the camera glides from one to the other. Q and E tilt the view.`}</p>
      <div className='flex flex-wrap items-center gap-3'>
        <Mini
          onClick={() =>
            video.current && (video.current.paused ? video.current.play() : video.current.pause())
          }>
          {t`Play / Pause`}
        </Mini>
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
      <label className='flex items-center gap-3'>
        {t`Tilt`}
        <input
          type='range'
          min={-180}
          max={180}
          value={look.roll}
          onChange={(e) => aim({ roll: Number(e.target.value) })}
          className='min-w-48 flex-1'
        />
      </label>
      <label className='flex items-center gap-3'>
        {t`Zoom`}
        <input
          type='range'
          min={20}
          max={150}
          value={170 - look.fov}
          onChange={(e) => aim({ fov: 170 - Number(e.target.value) })}
          className='min-w-48 flex-1'
        />
      </label>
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
                {Math.round(one.yaw)}° · {Math.round(one.pitch)}° · {Math.round(one.roll)}° ·{' '}
                {Math.round(one.fov)}°
              </span>
              <Mini
                label={t`Go to the snapshot at ${clockOf(one.at)}`}
                onClick={() => onSeek(one.at)}>
                {t`Go to`}
              </Mini>
              <Mini
                label={t`Remove the snapshot at ${clockOf(one.at)}`}
                onClick={() => remove(one)}>
                {t`Remove`}
              </Mini>
            </li>
          ))}
      </ul>
    </div>
  )
}

export { SnapshotPanel, useSnapshots }
