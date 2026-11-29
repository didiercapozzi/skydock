import { describe, expect, it } from 'vitest'
import { corners, flowOf, pyramidOf } from '../src/flow'
import type { Grey } from '../src/flow'

const SIZE = 120

const texture = (shiftX: number, shiftY: number, scale = 1): Grey => {
  const data = new Float32Array(SIZE * SIZE)
  for (let y = 0; y < SIZE; y++)
    for (let x = 0; x < SIZE; x++) {
      const [u, v] = [
        (x - shiftX - SIZE / 2) / scale + SIZE / 2,
        (y - shiftY - SIZE / 2) / scale + SIZE / 2
      ]
      data[y * SIZE + x] =
        128 +
        50 * Math.sin(u * 0.31 + Math.cos(v * 0.17) * 2) +
        40 * Math.cos(v * 0.27 + Math.sin(u * 0.13) * 3) +
        25 * Math.sin((u + v) * 0.11)
    }
  return { data, width: SIZE, height: SIZE }
}

describe('following points from one picture to the next', () => {
  it('finds points to follow where the picture has something to hold on to', () => {
    const points = corners(texture(0, 0), { x: 60, y: 60, size: 40 }, 40)

    expect(points.length).toBeGreaterThan(10)
    for (const point of points) expect(Math.hypot(point.x - 60, point.y - 60)).toBeLessThan(40)
  })

  it('moves by what the picture moved by, to a fraction of a pixel, even when it moved several pixels', () => {
    const before = pyramidOf(texture(0, 0))
    const after = pyramidOf(texture(5.4, -3.2))
    const points = corners(before[0]!, { x: 60, y: 60, size: 40 }, 40)

    const { by, moves } = flowOf(before, after, points)

    expect(moves.length).toBeGreaterThan(8)
    expect(by!.x).toBeCloseTo(5.4, 0)
    expect(by!.y).toBeCloseTo(-3.2, 0)
  })

  it('says the part grew when its points spread out', () => {
    const before = pyramidOf(texture(0, 0))
    const after = pyramidOf(texture(0, 0, 1.08))
    const points = corners(before[0]!, { x: 60, y: 60, size: 50 }, 50)

    const { scale } = flowOf(before, after, points)

    expect(scale).toBeGreaterThan(1.02)
  })

  it('gives up on points that do not come back to where they started', () => {
    const before = pyramidOf(texture(0, 0))
    const noise = new Float32Array(SIZE * SIZE).map((_, i) => ((i * 7919) % 251) as number)
    const after = pyramidOf({ data: noise, width: SIZE, height: SIZE })
    const points = corners(before[0]!, { x: 60, y: 60, size: 40 }, 40)

    const { moves } = flowOf(before, after, points)

    expect(moves.length).toBeLessThan(points.length / 2)
  })

  it('follows the part and not the still background when the part is smaller than the box', () => {
    const size = SIZE
    const build = (move: number) => {
      const data = new Float32Array(size * size)
      for (let y = 0; y < size; y++)
        for (let x = 0; x < size; x++) {
          const [px, py] = [x - 60 - move, y - 60]
          const inside = px * px + py * py < 12 * 12
          data[y * size + x] = inside
            ? 128 + 60 * Math.sin(px * 0.6 + py * 0.2) * Math.cos(py * 0.5)
            : 128 +
              50 * Math.sin(x * 0.29 + Math.cos(y * 0.19) * 2) +
              40 * Math.cos(y * 0.23 + x * 0.07)
        }
      return { data, width: size, height: size } as Grey
    }
    const before = pyramidOf(build(0))
    const after = pyramidOf(build(2.5))
    const points = corners(before[0]!, { x: 60, y: 60, size: 56 }, 60)

    const { by } = flowOf(before, after, points, { centre: { x: 60, y: 60 }, spread: 10 })

    expect(by!.x).toBeGreaterThan(1.5)
  })
})
