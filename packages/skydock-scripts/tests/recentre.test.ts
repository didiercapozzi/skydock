import { describe, expect, it } from 'vitest'
import { smoothPath, springStep } from '../src/recentre'
import type { Camera } from '../src/recentre'
import { lookingAt, seenAt } from '../src/sphere'

const shaky = (count: number, perStep: number, noise: number) =>
  Array.from({ length: count }, (_, i) => ({
    at: i * 0.05,
    yaw: ((i * perStep + (i % 2 ? noise : -noise) + 540) % 360) - 180,
    pitch: 5 + (i % 3 === 0 ? noise : -noise / 2)
  }))

const acceleration = (path: Array<{ yaw: number }>) =>
  path.slice(2).map((one, i) => Math.abs(one.yaw - 2 * path[i + 1]!.yaw + path[i]!.yaw))

describe('smoothing the path of what is followed', () => {
  it('takes the shake out of it, and keeps where the part really went', () => {
    const raw = shaky(100, 0.8, 3)

    const smooth = smoothPath(raw)

    expect(Math.max(...acceleration(smooth))).toBeLessThan(Math.max(...acceleration(raw)) / 5)
    expect(Math.abs(smooth[50]!.yaw - 50 * 0.8)).toBeLessThan(1)
  })

  it('goes through 180 without a jump', () => {
    const raw = Array.from({ length: 60 }, (_, i) => ({
      at: i * 0.05,
      yaw: ((170 + i * 0.5 + 540) % 360) - 180,
      pitch: 0
    }))

    const smooth = smoothPath(raw)

    for (let i = 1; i < smooth.length; i++) {
      const jump = Math.abs(((smooth[i]!.yaw - smooth[i - 1]!.yaw + 540) % 360) - 180)
      expect(jump).toBeLessThan(1)
    }
  })

  it('leaves a path of one or two moments as it is', () => {
    const path = [{ at: 0, yaw: 10, pitch: 0 }]

    expect(smoothPath(path)).toEqual(path)
  })
})

describe('a camera that goes after what is followed', () => {
  it('starts on it, and then goes after it smoothly, without overshooting, and gets there', () => {
    let camera: Camera | null = springStep(null, { yaw: 0, pitch: 0 }, 0.05)
    const yaws: number[] = []
    for (let i = 0; i < 60; i++) {
      camera = springStep(camera, { yaw: 30, pitch: 10 }, 0.05)
      yaws.push(camera.yaw)
    }

    expect(Math.max(...yaws)).toBeLessThan(30.5)
    expect(yaws.at(-1)).toBeCloseTo(30, 0)
    expect(camera!.pitch).toBeCloseTo(10, 0)
  })

  it('does not follow every little shake of the part', () => {
    const raw = shaky(100, 0, 3)
    let camera: Camera | null = null
    const yaws: number[] = []
    for (const one of raw) {
      camera = springStep(camera, one, 0.05)
      yaws.push(camera.yaw)
    }

    expect(Math.max(...yaws.slice(20)) - Math.min(...yaws.slice(20))).toBeLessThan(3)
  })

  it('goes round the circle the short way', () => {
    let camera: Camera | null = springStep(null, { yaw: 175, pitch: 0 }, 0.05)

    camera = springStep(camera, { yaw: -170, pitch: 0 }, 0.05)

    expect(camera.yawSpeed).toBeGreaterThan(0)
  })
})

describe('where a direction is in the picture the camera shows', () => {
  it('is the opposite of where the picture looks, for any camera', () => {
    const camera = { yaw: 40, pitch: 20, roll: 15, fov: 80 }
    for (const [x, y] of [
      [0, 0],
      [0.5, 0.3],
      [-0.7, -0.4],
      [0.9, 0.8]
    ]) {
      const there = lookingAt(x!, y!, camera, 16 / 9)

      const seen = seenAt(there.lon, there.lat, camera, 16 / 9)!

      expect(seen.x).toBeCloseTo(x!, 5)
      expect(seen.y).toBeCloseTo(y!, 5)
    }
  })

  it('is nothing behind the camera', () => {
    expect(seenAt(180, 0, { yaw: 0, pitch: 0, roll: 0, fov: 90 }, 1)).toBeNull()
  })
})
