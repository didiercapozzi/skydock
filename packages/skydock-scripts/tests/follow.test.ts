// @vitest-environment node
import { execFileSync } from 'node:child_process'
import * as fs from 'node:fs'
import * as path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { FOLLOW_HEIGHT, FOLLOW_WIDTH, followIn, trackFrames } from '../src/follow'
import { createTmpDir } from './fixtures'

const RAD = Math.PI / 180

const background = () => {
  const frame = new Uint8Array(FOLLOW_WIDTH * FOLLOW_HEIGHT)
  let seed = 7
  for (let i = 0; i < frame.length; i++) {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff
    frame[i] = 60 + (seed % 50)
  }
  return frame
}

const BACKGROUND = background()

const frameWith = (lon: number, lat: number, drift = 0, radius = 7) => {
  const frame = BACKGROUND.slice()
  const [sinLat, cosLat] = [Math.sin(lat * RAD), Math.cos(lat * RAD)]
  const spreadLon = (radius + 5) / Math.max(0.2, Math.cos(lat * RAD))
  const x0 = Math.floor(((lon - spreadLon + 180) / 360) * FOLLOW_WIDTH)
  const x1 = Math.ceil(((lon + spreadLon + 180) / 360) * FOLLOW_WIDTH)
  const y0 = Math.max(0, Math.floor(((90 - lat - radius - 5) / 180) * FOLLOW_HEIGHT))
  const y1 = Math.min(FOLLOW_HEIGHT - 1, Math.ceil(((90 - lat + radius + 5) / 180) * FOLLOW_HEIGHT))
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++) {
      const px = ((x % FOLLOW_WIDTH) + FOLLOW_WIDTH) % FOLLOW_WIDTH
      const here = {
        lon: ((px + 0.5) / FOLLOW_WIDTH) * 360 - 180,
        lat: 90 - ((y + 0.5) / FOLLOW_HEIGHT) * 180
      }
      const across = ((here.lon - lon + 540) % 360) - 180
      const dot =
        sinLat * Math.sin(here.lat * RAD) +
        cosLat * Math.cos(here.lat * RAD) * Math.cos(across * RAD)
      if (Math.acos(Math.min(1, dot)) / RAD > radius) continue
      const index =
        Math.floor((across * Math.cos(here.lat * RAD) + 20) / 2.2) * 31 +
        Math.floor((here.lat - lat + 20) / 2.2) * 17
      const cell = (index & 7) ^ ((index & 15) < drift ? 5 : 0)
      frame[y * FOLLOW_WIDTH + px] = 130 + cell * 15
    }
  return frame
}

async function* walking(
  from: { lon: number; lat: number },
  perStep: { lon: number; lat: number },
  count: number
) {
  for (let i = 0; i < count; i++)
    yield frameWith(((from.lon + perStep.lon * i + 540) % 360) - 180, from.lat + perStep.lat * i)
}

const truth = (
  from: { lon: number; lat: number },
  perStep: { lon: number; lat: number },
  i: number
) => ({
  yaw: ((from.lon + perStep.lon * i + 540) % 360) - 180,
  pitch: from.lat + perStep.lat * i
})

const apart = (a: { yaw: number; pitch: number }, b: { yaw: number; pitch: number }) => {
  const across = Math.abs(((a.yaw - b.yaw + 540) % 360) - 180)
  return Math.max(across, Math.abs(a.pitch - b.pitch))
}

describe('following a part of a 360 picture', () => {
  it('keeps on a patch that crosses the seam of the picture', async () => {
    const from = { lon: 168, lat: 15 }
    const step = { lon: 1.4, lat: 0.2 }

    const { keys, stoppedBecause } = await trackFrames({
      frames: walking(from, step, 24),
      start: 5,
      at: { yaw: from.lon, pitch: from.lat },
      size: 14
    })

    expect(stoppedBecause).toBe('ended')
    expect(keys).toHaveLength(24)
    expect(keys[0]!.at).toBe(5)
    expect(keys[23]!.at).toBeCloseTo(6.15)
    keys.forEach((key, i) => expect(apart(key, truth(from, step, i))).toBeLessThan(3))
  })

  it('keeps on a patch that rises near the pole', async () => {
    const from = { lon: -20, lat: 62 }
    const step = { lon: 2.5, lat: 0.9 }

    const { keys } = await trackFrames({
      frames: walking(from, step, 20),
      start: 0,
      at: { yaw: from.lon, pitch: from.lat },
      size: 14
    })

    expect(keys).toHaveLength(20)
    keys.forEach((key, i) => expect(apart(key, truth(from, step, i))).toBeLessThan(4))
  })

  it('stops when it has lost the patch for good, and keeps only what it followed', async () => {
    async function* vanishing() {
      for (let i = 0; i < 6; i++) yield frameWith(10 + i, 0)
      for (let i = 0; i < 16; i++) yield BACKGROUND
    }

    const { keys, stoppedBecause } = await trackFrames({
      frames: vanishing(),
      start: 0,
      at: { yaw: 10, pitch: 0 },
      size: 14
    })

    expect(stoppedBecause).toBe('lost')
    expect(keys).toHaveLength(6)
  })

  it('carries on through a short time without the patch, and finds it again', async () => {
    async function* hidden() {
      for (let i = 0; i < 8; i++) yield frameWith(10 + i * 1.5, 5)
      for (let i = 8; i < 13; i++) yield BACKGROUND
      for (let i = 13; i < 24; i++) yield frameWith(10 + i * 1.5, 5)
    }

    const { keys, stoppedBecause } = await trackFrames({
      frames: hidden(),
      start: 0,
      at: { yaw: 10, pitch: 5 },
      size: 14
    })

    expect(stoppedBecause).toBe('ended')
    expect(keys).toHaveLength(24)
    expect(apart(keys[23]!, { yaw: 10 + 23 * 1.5, pitch: 5 })).toBeLessThan(4)
  })

  it('keeps on a patch whose look changes a little at every image, until it is nothing like the first', async () => {
    async function* changing() {
      for (let i = 0; i < 30; i++) yield frameWith(20 + i * 1.2, -10, i)
    }

    const { keys, stoppedBecause } = await trackFrames({
      frames: changing(),
      start: 0,
      at: { yaw: 20, pitch: -10 },
      size: 14
    })

    expect(stoppedBecause).toBe('ended')
    expect(keys).toHaveLength(30)
    expect(apart(keys[29]!, { yaw: 20 + 29 * 1.2, pitch: -10 })).toBeLessThan(6)
  })

  it('keeps on a patch that moves away and gets nearly three times smaller, and one that comes near and grows', async () => {
    const [away, near] = [
      trackFrames({
        frames: (async function* () {
          for (let i = 0; i < 70; i++) yield frameWith(0 + i * 0.6, 8, 0, 11 - (i / 70) * 7)
        })(),
        start: 0,
        at: { yaw: 0, pitch: 8 },
        size: 22
      }),
      trackFrames({
        frames: (async function* () {
          for (let i = 0; i < 70; i++) yield frameWith(-30 + i * 0.6, -4, 0, 2.5 + (i / 70) * 9)
        })(),
        start: 0,
        at: { yaw: -30, pitch: -4 },
        size: 5
      })
    ]

    const [first, second] = await Promise.all([away, near])

    expect(first.stoppedBecause).toBe('ended')
    expect(first.keys).toHaveLength(70)
    expect(apart(first.keys[69]!, { yaw: 69 * 0.6, pitch: 8 })).toBeLessThan(4)
    expect(second.stoppedBecause).toBe('ended')
    expect(second.keys).toHaveLength(70)
    expect(apart(second.keys[69]!, { yaw: -30 + 69 * 0.6, pitch: -4 })).toBeLessThan(4)
  }, 60_000)

  it('stops when asked to, after the image it was on', async () => {
    let seen = 0
    const { keys, stoppedBecause } = await trackFrames({
      frames: walking({ lon: 0, lat: 0 }, { lon: 1, lat: 0 }, 30),
      start: 0,
      at: { yaw: 0, pitch: 0 },
      size: 14,
      stopped: () => ++seen >= 5
    })

    expect(stoppedBecause).toBe('asked')
    expect(keys).toHaveLength(5)
  })
})

describe('following in a video file', () => {
  let dir: string
  beforeEach(() => {
    dir = createTmpDir('skydock-follow-')
  })
  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }))

  it('follows a bright box moving along the equator of a flat 2:1 film', async () => {
    const film = path.join(dir, 'box.mp4')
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
    const yawOf = (x: number) => ((x + 50) / FOLLOW_WIDTH) * 360 - 180

    const { follow } = await followIn({
      src: film,
      start: 0,
      end: 2.5,
      at: { yaw: yawOf(200), pitch: 0 },
      size: 14
    })

    expect(follow).not.toBeNull()
    expect(follow!.keys.length).toBeGreaterThan(15)
    const last = follow!.keys.at(-1)!
    expect(last.yaw - follow!.keys[0]!.yaw).toBeGreaterThan(20)
  }, 60_000)
})
