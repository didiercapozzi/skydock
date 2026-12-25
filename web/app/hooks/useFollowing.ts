import { t } from '@lingui/core/macro'
import { springStep } from '@skydock/scripts/client'
import { useEffect, useEffectEvent, useRef } from 'react'
import { z } from 'zod'
import { followKeySchema, followSchema } from '../../../packages/skydock-scripts/src/reframeShape'
import { typingInField, withModifier } from '../helpers/keys'
import { linesOf } from '../helpers/lines'
import { routingEngine } from '../helpers/routing'
import type { Follow, Snapshots } from './useSnapshots'
import { useStateOf } from './useStateOf'

type Aim = { yaw: number; pitch: number }

type Doing = 'choosing' | { paused: boolean; live: (Aim & { size: number; target: Aim }) | null }

const answerSchema = z.object({
  ok: z.boolean(),
  error: z.string().optional(),
  follow: followSchema.nullish(),
  stoppedBecause: z.string().optional()
})

const saidSchema = z.union([
  z.object({ step: followKeySchema }),
  z.object({ done: answerSchema }),
  answerSchema.transform((done) => ({ done }))
])

const joined = (was: Follow | null, found: Follow): Follow =>
  was && was.start < found.start
    ? {
        start: was.start,
        end: found.end,
        keys: [...was.keys.filter(({ at }) => at < found.start), ...found.keys]
      }
    : found

const hearFollow = async (
  body: ReadableStream<Uint8Array>,
  start: number,
  onStep: (at: number, seen: Aim & { target: Aim }) => void
) => {
  let camera: ReturnType<typeof springStep> | null = null
  let last = start
  for await (const line of linesOf(body)) {
    const heard = saidSchema.parse(JSON.parse(line))
    if ('done' in heard) return heard.done
    const { at, ...target } = heard.step
    camera = springStep(camera, heard.step, at - last)
    last = at
    onStep(at, { yaw: camera.yaw, pitch: camera.pitch, target })
  }
  return null
}

const useFollowing = ({
  fileId,
  at,
  snaps,
  follow,
  onFollowChange,
  seek
}: {
  fileId: string
  at: number
  snaps: Snapshots
  follow: Follow | null
  onFollowChange: (follow: Follow | null) => void
  seek: (seconds: number) => void
}) => {
  const [doing, setDoing] = useStateOf<Doing | null>(fileId, null)
  const [said, setSaid] = useStateOf<string | null>(fileId, null)
  const asked = useRef<AbortController>(undefined)
  const tracking = typeof doing === 'object' ? doing : null
  const isTracking = tracking !== null

  const post = (body: Record<string, unknown>, signal?: AbortSignal) =>
    fetch(routingEngine.href({ url: '/api/follow' }), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ fileId, ...body }),
      signal
    })

  const pause = () => {
    if (!tracking) return
    setDoing({ ...tracking, paused: !tracking.paused })
    void post({ intent: tracking.paused ? 'resume' : 'pause' })
  }
  const onKey = useEffectEvent((e: KeyboardEvent) => {
    const pressing = e.target instanceof HTMLButtonElement
    if (e.key !== 'Enter' || withModifier(e) || typingInField(e) || pressing) return
    e.preventDefault()
    pause()
  })
  useEffect(() => {
    if (!isTracking) return
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [isTracking])
  useEffect(() => () => asked.current?.abort(), [fileId])

  const select = async ({ size, ...target }: Aim & { size: number }) => {
    if (snaps.keys.length === 0) snaps.snap()
    setDoing({ paused: false, live: null })
    setSaid(null)
    asked.current = new AbortController()
    const { signal } = asked.current

    const track = async () => {
      const { body } = await post({ intent: 'start', start: at, size, ...target }, signal)
      if (!body) return null
      return hearFollow(body, at, (now, seen) => {
        setDoing((doing) => ({
          paused: typeof doing === 'object' && Boolean(doing?.paused),
          live: { ...seen, size }
        }))
        seek(now)
      })
    }
    const found = await track().catch(() => undefined)
    if (signal.aborted) return
    setDoing(null)
    if (!found?.ok) setSaid(found?.error ?? t`The part could not be followed.`)
    else if (!found.follow) setSaid(t`The part could not be followed from here.`)
    else {
      onFollowChange(joined(follow, found.follow))
      if (found.stoppedBecause === 'lost') setSaid(t`Stopped: the part was lost.`)
    }
  }

  return {
    choosing: doing === 'choosing',
    tracking,
    said,
    follow,
    choose: () => setDoing(doing === 'choosing' ? null : 'choosing'),
    select,
    pause,
    stop: () => void post({ intent: 'stop' }),
    endHere: () => {
      const keys = follow?.keys.filter((one) => one.at <= at) ?? []
      onFollowChange(follow && keys.length > 0 ? { ...follow, end: at, keys } : null)
    },
    remove: () => {
      if (follow) seek(follow.start)
      onFollowChange(null)
    }
  }
}

type Following = ReturnType<typeof useFollowing>

export { useFollowing }
export type { Following }
