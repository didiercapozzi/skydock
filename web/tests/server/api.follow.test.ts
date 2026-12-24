import { execFileSync } from 'node:child_process'
import * as fs from 'node:fs'
import * as path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { saveManifest } from '@skydock/scripts'
import { action } from '../../app/routes/api.follow'
import { createTmpDir } from './fixtures'

type Answer = {
  ok: boolean
  error?: string
  follow?: { start: number; end: number; keys: Array<{ at: number; yaw: number }> } | null
}

let folder = ''
let was: string | undefined

beforeEach(async () => {
  folder = createTmpDir('skydock-api-follow-')
  was = process.env.SKYDOCK_OUTPUT_DIR
  process.env.SKYDOCK_OUTPUT_DIR = folder
  const film = path.join(folder, 'box.mp4')
  execFileSync('ffmpeg', [
    '-v',
    'error',
    '-y',
    '-f',
    'lavfi',
    '-i',
    'testsrc2=s=1536x768:r=10:d=3',
    '-f',
    'lavfi',
    '-i',
    'color=c=white:s=100x100:r=10:d=3',
    '-f',
    'lavfi',
    '-i',
    'color=c=black:s=20x40:r=10:d=3',
    '-filter_complex',
    "[0][1]overlay=x='200+80*t':y=330:eval=frame[a];[a][2]overlay=x='230+80*t':y=360:eval=frame",
    '-c:v',
    'libx264',
    '-crf',
    '10',
    '-pix_fmt',
    'yuv420p',
    film
  ])
  await saveManifest(path.join(folder, 'manifest.json'), {
    version: 1,
    createdAt: '2026-08-01',
    files: [{ path: film, size: 1, mtime: 1, filename: 'box.mp4', id: 'v1' }],
    groups: [],
    destinations: []
  } as never)
})

afterEach(() => {
  fs.rmSync(folder, { recursive: true, force: true })
  if (was === undefined) delete process.env.SKYDOCK_OUTPUT_DIR
  else process.env.SKYDOCK_OUTPUT_DIR = was
})

const steps: Array<{ at: number; yaw: number; pitch: number; score: number }> = []

const ask = async (body: unknown) => {
  const response = await action({
    request: new Request('http://localhost/api/follow', {
      method: 'POST',
      body: JSON.stringify(body)
    }),
    params: {},
    context: {} as never
  } as never)
  if (!(response.headers.get('content-type') ?? '').includes('ndjson'))
    return (await response.json()) as Answer
  const said = (await response.text())
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line))
  steps.push(...said.filter((one) => one.step).map((one) => one.step))
  return said.at(-1).done as Answer
}

describe('following a part of a file', () => {
  it('tells each step as it is found, then answers with the path of the part, from where it was chosen', async () => {
    steps.length = 0
    const said = await ask({
      intent: 'start',
      fileId: 'v1',
      start: 0,
      end: 2.5,
      yaw: (250 / 1536) * 360 - 180,
      pitch: 0,
      size: 14
    })

    expect(said.ok).toBe(true)
    expect(steps.length).toBe(said.follow!.keys.length)
    expect(steps[0]).toMatchObject({ at: 0, score: 1 })
    expect(said.follow?.start).toBe(0)
    expect(said.follow!.keys.length).toBeGreaterThan(15)
    expect(said.follow!.keys.at(-1)!.yaw - said.follow!.keys[0]!.yaw).toBeGreaterThan(20)
  }, 60_000)

  it('refuses a file it does not know, and a request that makes no sense', async () => {
    expect(
      await ask({ intent: 'start', fileId: 'nope', start: 0, yaw: 0, pitch: 0, size: 10 })
    ).toMatchObject({
      ok: false,
      error: 'That file is not there.'
    })
    expect(await ask({ intent: 'start', fileId: 'v1', start: -1 })).toMatchObject({ ok: false })
  })

  it('has nothing to stop when nothing is being followed', async () => {
    expect(await ask({ intent: 'stop', fileId: 'v1' })).toEqual({ ok: true, paused: false })
  })

  it('lets go of a file whose follow was waiting when the preview was closed', async () => {
    const start = { intent: 'start', fileId: 'v1', start: 0, end: 2.9, yaw: 0, pitch: 0, size: 14 }
    const response = (await action({
      request: new Request('http://localhost/api/follow', {
        method: 'POST',
        body: JSON.stringify(start)
      }),
      params: {},
      context: {} as never
    } as never)) as Response
    const reader = response.body!.getReader()
    await reader.read()
    expect(await ask({ intent: 'pause', fileId: 'v1' })).toMatchObject({ ok: true, paused: true })
    await new Promise((resolve) => setTimeout(resolve, 300))

    await reader.cancel()

    await vi.waitFor(
      async () => expect(await ask({ ...start, end: 0.2 })).toMatchObject({ ok: true }),
      { timeout: 10_000 }
    )
  }, 60_000)

  it('waits when asked to pause, and goes on from where it was when asked to carry on', async () => {
    const response = (await action({
      request: new Request('http://localhost/api/follow', {
        method: 'POST',
        body: JSON.stringify({
          intent: 'start',
          fileId: 'v1',
          start: 0,
          end: 2.9,
          yaw: (250 / 1536) * 360 - 180,
          pitch: 0,
          size: 14
        })
      }),
      params: {},
      context: {} as never
    } as never)) as Response
    const reader = response.body!.getReader()
    const decoder = new TextDecoder()
    let seen = 0
    let held = ''
    let finished = false
    const read = (async () => {
      for (;;) {
        const { value, done } = await reader.read()
        if (done) break
        held += decoder.decode(value, { stream: true })
        const lines = held.split('\n')
        held = lines.pop() ?? ''
        for (const line of lines.filter(Boolean)) {
          if (JSON.parse(line).step) seen++
          else finished = true
        }
      }
    })()
    await vi.waitFor(() => expect(seen).toBeGreaterThan(2), { timeout: 20_000 })

    expect(await ask({ intent: 'pause', fileId: 'v1' })).toMatchObject({ ok: true, paused: true })
    await new Promise((resolve) => setTimeout(resolve, 600))
    const stopped = seen
    await new Promise((resolve) => setTimeout(resolve, 1200))

    expect(seen - stopped).toBeLessThanOrEqual(1)
    expect(finished).toBe(false)
    expect(await ask({ intent: 'resume', fileId: 'v1' })).toMatchObject({ ok: true, paused: false })
    await read

    expect(seen).toBeGreaterThan(stopped + 5)
    expect(finished).toBe(true)
  }, 90_000)
})
