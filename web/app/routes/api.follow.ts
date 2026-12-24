import { t } from '@lingui/core/macro'
import { getManifestPath, getOutputDir, loadManifestAsync, messageOf } from '@skydock/scripts'
import { z } from 'zod'
import { followIn } from '../../../packages/skydock-scripts/src/follow'
import type { Route } from './+types/api.follow'

const bodySchema = z.discriminatedUnion('intent', [
  z.object({
    intent: z.literal('start'),
    fileId: z.string(),
    start: z.number().min(0),
    end: z.number().min(0).nullable().optional(),
    yaw: z.number().min(-180).max(180),
    pitch: z.number().min(-90).max(90),
    size: z.number().min(3).max(60)
  }),
  z.object({ intent: z.enum(['stop', 'pause', 'resume']), fileId: z.string() })
])

const pause = () => {
  let release = () => {}
  const promise = new Promise<void>((resolve) => (release = resolve))
  return { promise, release }
}

type Following = { asked: AbortController; held?: ReturnType<typeof pause> }

const following = new Map<string, Following>()

const resume = (going: Following) => {
  going.held?.release()
  going.held = undefined
}

const stop = (going: Following) => {
  going.asked.abort()
  resume(going)
}

const action = async ({ request }: Route.ActionArgs) => {
  const parsed = bodySchema.safeParse(await request.json())
  if (!parsed.success)
    return Response.json({ ok: false, error: t`Nothing to follow.` }, { status: 400 })
  const body = parsed.data
  if (body.intent !== 'start') {
    const going = following.get(body.fileId)
    if (going && body.intent === 'pause') going.held ??= pause()
    else if (going) (body.intent === 'stop' ? stop : resume)(going)
    return Response.json({ ok: true, paused: Boolean(going?.held) })
  }
  const manifest = await loadManifestAsync(getManifestPath(getOutputDir()))
  const file = manifest?.files.find((one) => one.id === body.fileId)
  if (!file) return Response.json({ ok: false, error: t`That file is not there.` }, { status: 404 })
  if (following.has(body.fileId))
    return Response.json({ ok: false, error: t`It is being followed already.` }, { status: 409 })
  const going: Following = { asked: new AbortController() }
  following.set(body.fileId, going)
  request.signal.addEventListener('abort', () => stop(going), { once: true })
  const lines = new TextEncoder()
  const stream = new ReadableStream({
    async start(controller) {
      const send = (what: unknown) => controller.enqueue(lines.encode(`${JSON.stringify(what)}\n`))
      try {
        const { follow, stoppedBecause } = await followIn({
          src: file.path,
          start: body.start,
          end: body.end ?? null,
          at: { yaw: body.yaw, pitch: body.pitch },
          size: body.size,
          signal: going.asked.signal,
          hold: () => going.held?.promise,
          onStep: (step) => send({ step })
        })
        send({ done: { ok: true, follow, stoppedBecause } })
      } catch (e) {
        send({ done: { ok: false, error: messageOf(e) } })
      } finally {
        following.delete(body.fileId)
        controller.close()
      }
    },
    cancel: () => stop(going)
  })
  return new Response(stream, { headers: { 'content-type': 'application/x-ndjson' } })
}

export { action }
