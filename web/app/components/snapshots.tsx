import { t } from '@lingui/core/macro'
import { cameraWith, springStep } from '@skydock/scripts/client'
import type { ReframeKey } from '@skydock/scripts/client'
import { routingEngine } from '../helpers/routing'
import type { ManifestFile } from './types'
import { useEffect, useEffectEvent, useState } from 'react'
import { clockOf } from '../helpers/filmTimeline'
import { Go, Mini } from './buttons'
import type { Look } from './reframe-view'

const CAMERA: Look = { yaw: 0, pitch: 0, roll: 0, fov: 90 }

type Follow = NonNullable<ManifestFile['follow']>

const SAME_KEY = 0.25

const TILT_STEP = 2

const useSnapshots = (
  keys: ReframeKey[],
  setKeys: (keys: ReframeKey[]) => void,
  at: number,
  listening: boolean,
  follow?: Follow | null
) => {
  const [held, setDraft] = useState<{ at: number; look: Look } | null>(null)
  const draft = held?.at === at ? held.look : null
  const look = draft ?? (keys.length > 0 ? cameraWith({ keys }, follow, at) : CAMERA)
  const here = keys.find((one) => Math.abs(one.at - at) <= SAME_KEY / 2)

  const lookAt = (seconds: number, paused: boolean) =>
    draft && paused ? draft : keys.length > 0 ? cameraWith({ keys }, follow, seconds) : look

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

type Target = { yaw: number; pitch: number; size: number }

const useFollowing = ({
  fileId,
  at,
  snaps,
  follow,
  onFollowChange,
  seek
}: {
  fileId: string | undefined
  at: number
  snaps: Snapshots
  follow: Follow | null
  onFollowChange: (follow: Follow | null) => void
  seek: (seconds: number) => void
}) => {
  const [selecting, setSelecting] = useState(false)
  const [tracking, setTracking] = useState(false)
  const [paused, setPaused] = useState(false)
  const [said, setSaid] = useState<string | null>(null)
  const [live, setLive] = useState<{
    yaw: number
    pitch: number
    size: number
    target: { yaw: number; pitch: number }
  } | null>(null)
  const post = (body: Record<string, unknown>) =>
    fetch(routingEngine.href({ url: '/api/follow' }), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ fileId, ...body })
    })

  const pauseOnKey = useEffectEvent((e: KeyboardEvent) => {
    const typing =
      e.target instanceof HTMLElement &&
      e.target.matches('textarea, select, input:not([type=range]), button')
    if (e.key !== 'Enter' || e.ctrlKey || e.metaKey || e.altKey || typing) return
    e.preventDefault()
    setPaused(!paused)
    void post({ intent: paused ? 'resume' : 'pause' })
  })

  useEffect(() => {
    if (!tracking) return
    window.addEventListener('keydown', pauseOnKey)
    return () => window.removeEventListener('keydown', pauseOnKey)
  }, [tracking])

  const select = async (target: Target) => {
    setSelecting(false)
    if (!fileId) return
    if (snaps.keys.length === 0) snaps.snap()
    setTracking(true)
    setSaid(null)
    type Answer = { ok: boolean; error?: string; follow?: Follow | null; stoppedBecause?: string }
    try {
      const response = await post({ intent: 'start', start: at, ...target })
      let camera: ReturnType<typeof springStep> | null = null
      let lastAt = at
      let answer: Answer = { ok: false }
      if (response.body && (response.headers.get('content-type') ?? '').includes('ndjson')) {
        const reader = response.body.getReader()
        const decoder = new TextDecoder()
        let held = ''
        for (;;) {
          const { value, done } = await reader.read()
          if (done) break
          held += decoder.decode(value, { stream: true })
          const lines = held.split('\n')
          held = lines.pop() ?? ''
          for (const line of lines.filter(Boolean)) {
            const said = JSON.parse(line) as {
              step?: { at: number; yaw: number; pitch: number }
              done?: Answer
            }
            if (said.step) {
              camera = springStep(camera, said.step, said.step.at - lastAt)
              lastAt = said.step.at
              setLive({
                yaw: camera.yaw,
                pitch: camera.pitch,
                size: target.size,
                target: { yaw: said.step.yaw, pitch: said.step.pitch }
              })
              seek(said.step.at)
            } else if (said.done) answer = said.done
          }
        }
      } else answer = (await response.json()) as Answer
      if (!answer.ok) setSaid(answer.error ?? t`The part could not be followed.`)
      else if (!answer.follow) setSaid(t`The part could not be followed from here.`)
      else {
        const found = answer.follow
        onFollowChange(
          follow && follow.start < found.start
            ? {
                start: follow.start,
                end: found.end,
                keys: [...follow.keys.filter((one) => one.at < found.start), ...found.keys]
              }
            : found
        )
        if (answer.stoppedBecause === 'lost') setSaid(t`Stopped: the part was lost.`)
      }
    } catch {
      setSaid(t`The part could not be followed.`)
    } finally {
      setTracking(false)
      setPaused(false)
      setLive(null)
    }
  }

  return {
    selecting,
    tracking,
    said,
    live,
    follow,
    begin: () => setSelecting(!selecting),
    select,
    paused,
    pause: () => {
      setPaused(!paused)
      void post({ intent: paused ? 'resume' : 'pause' })
    },
    stop: () => {
      setPaused(false)
      void post({ intent: 'stop' })
    },
    endHere: () => {
      if (!follow) return
      const keys = follow.keys.filter((one) => one.at <= at)
      onFollowChange(keys.length > 0 ? { start: follow.start, end: at, keys } : null)
    },
    remove: () => {
      if (follow) seek(follow.start)
      onFollowChange(null)
    }
  }
}

type Following = ReturnType<typeof useFollowing>

const SnapshotPanel = ({
  snaps,
  at,
  from,
  to,
  video,
  onSeek,
  following
}: {
  following?: Following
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
      {following && (
        <div className='flex flex-col gap-2'>
          <div className='flex flex-wrap items-center gap-3'>
            {following.tracking ? (
              <>
                <Go onClick={following.stop}>{t`Stop following`}</Go>
                <Mini
                  title={t`Pause or carry on the following (Enter)`}
                  pressed={following.paused}
                  onClick={following.pause}>
                  {following.paused ? t`Carry on following` : t`Pause following`}
                </Mini>
              </>
            ) : (
              <Mini
                pressed={following.selecting}
                onClick={following.begin}>
                {t`Follow a part`}
              </Mini>
            )}
            {following.follow && !following.tracking && (
              <>
                <Mini
                  disabled={at <= following.follow.start || at > following.follow.end}
                  onClick={following.endHere}>
                  {t`End the follow here`}
                </Mini>
                <Mini onClick={following.remove}>{t`Delete the follow`}</Mini>
              </>
            )}
          </div>
          {following.selecting && <p>{t`Drag a box around the part to follow, in the picture.`}</p>}
          {following.tracking && (
            <p>
              {following.paused
                ? t`Paused — press Enter to carry on, or Stop following to end it here.`
                : t`Following… press Enter to pause, or Stop following to end it where the picture is.`}
            </p>
          )}
          {following.said && <p>{following.said}</p>}
        </div>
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

export { SnapshotPanel, useFollowing, useSnapshots }
export type { Follow }
