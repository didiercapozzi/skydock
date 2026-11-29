type Grey = { data: Float32Array; width: number; height: number }

type Point = { x: number; y: number }

const LEVELS = 3
const HALF = 6
const ITERATIONS = 12
const BACK_ERROR = 0.6

const sample = (image: Grey, x: number, y: number) => {
  const x0 = Math.floor(x)
  const y0 = Math.floor(y)
  const [fx, fy] = [x - x0, y - y0]
  const at = (px: number, py: number) => image.data[py * image.width + px]!
  return (
    (at(x0, y0) * (1 - fx) + at(x0 + 1, y0) * fx) * (1 - fy) +
    (at(x0, y0 + 1) * (1 - fx) + at(x0 + 1, y0 + 1) * fx) * fy
  )
}

const inside = (image: Grey, x: number, y: number, margin: number) =>
  x >= margin && y >= margin && x < image.width - margin - 1 && y < image.height - margin - 1

const halved = (image: Grey): Grey => {
  const [width, height] = [image.width >> 1, image.height >> 1]
  const data = new Float32Array(width * height)
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      let sum = 0
      for (let dy = -1; dy <= 2; dy++)
        for (let dx = -1; dx <= 2; dx++) {
          const [px, py] = [
            Math.min(image.width - 1, Math.max(0, x * 2 + dx)),
            Math.min(image.height - 1, Math.max(0, y * 2 + dy))
          ]
          const weight = (dx === 0 || dx === 1 ? 3 : 1) * (dy === 0 || dy === 1 ? 3 : 1)
          sum += image.data[py * image.width + px]! * weight
        }
      data[y * width + x] = sum / 64
    }
  return { data, width, height }
}

const pyramidOf = (image: Grey) => {
  const levels = [image]
  for (let i = 1; i < LEVELS; i++) levels.push(halved(levels[i - 1]!))
  return levels
}

const corners = (image: Grey, box: { x: number; y: number; size: number }, count: number) => {
  const { data, width } = image
  const found: Array<{ x: number; y: number; strength: number }> = []
  const [x0, y0] = [
    Math.max(4, Math.floor(box.x - box.size / 2)),
    Math.max(4, Math.floor(box.y - box.size / 2))
  ]
  const [x1, y1] = [
    Math.min(image.width - 5, Math.ceil(box.x + box.size / 2)),
    Math.min(image.height - 5, Math.ceil(box.y + box.size / 2))
  ]
  const strength = new Float32Array(width * image.height)
  let best = 0
  for (let y = y0; y < y1; y++)
    for (let x = x0; x < x1; x++) {
      let [sxx, syy, sxy] = [0, 0, 0]
      for (let dy = -2; dy <= 2; dy++)
        for (let dx = -2; dx <= 2; dx++) {
          const i = (y + dy) * width + x + dx
          const gx = (data[i + 1]! - data[i - 1]!) / 2
          const gy = (data[i + width]! - data[i - width]!) / 2
          sxx += gx * gx
          syy += gy * gy
          sxy += gx * gy
        }
      const trace = sxx + syy
      const root = Math.sqrt(Math.max(0, (sxx - syy) ** 2 / 4 + sxy * sxy))
      const least = trace / 2 - root
      strength[y * width + x] = least
      if (least > best) best = least
    }
  if (best <= 0) return []
  for (let y = y0; y < y1; y++)
    for (let x = x0; x < x1; x++) {
      const here = strength[y * width + x]!
      if (here < best * 0.02) continue
      let biggest = true
      for (let dy = -3; dy <= 3 && biggest; dy++)
        for (let dx = -3; dx <= 3; dx++)
          if (strength[(y + dy) * width + x + dx]! > here) {
            biggest = false
            break
          }
      if (biggest) found.push({ x, y, strength: here })
    }
  return found
    .sort((a, b) => b.strength - a.strength)
    .slice(0, count)
    .map(({ x, y }) => ({ x, y }))
}

const trackOne = (before: Grey[], after: Grey[], start: Point, guess: Point) => {
  let [gx, gy] = [guess.x / 2 ** (LEVELS - 1), guess.y / 2 ** (LEVELS - 1)]
  for (let level = LEVELS - 1; level >= 0; level--) {
    const [from, to] = [before[level]!, after[level]!]
    const [px, py] = [start.x / 2 ** level, start.y / 2 ** level]
    if (!inside(from, px, py, HALF + 2)) return null
    let [gxx, gyy, gxy] = [0, 0, 0]
    const window: Array<[number, number, number, number]> = []
    for (let dy = -HALF; dy <= HALF; dy++)
      for (let dx = -HALF; dx <= HALF; dx++) {
        const [x, y] = [px + dx, py + dy]
        const ix = (sample(from, x + 1, y) - sample(from, x - 1, y)) / 2
        const iy = (sample(from, x, y + 1) - sample(from, x, y - 1)) / 2
        window.push([dx, dy, ix, iy])
        gxx += ix * ix
        gyy += iy * iy
        gxy += ix * iy
      }
    const det = gxx * gyy - gxy * gxy
    if (det < 1e-3 * window.length) return null
    for (let i = 0; i < ITERATIONS; i++) {
      let [bx, by] = [0, 0]
      if (!inside(to, px + gx, py + gy, HALF + 2)) return null
      for (const [dx, dy, ix, iy] of window) {
        const difference = sample(from, px + dx, py + dy) - sample(to, px + dx + gx, py + dy + gy)
        bx += difference * ix
        by += difference * iy
      }
      const [sx, sy] = [(gyy * bx - gxy * by) / det, (gxx * by - gxy * bx) / det]
      gx += sx
      gy += sy
      if (Math.abs(sx) + Math.abs(sy) < 0.01) break
    }
    if (level > 0) [gx, gy] = [gx * 2, gy * 2]
  }
  return { x: gx, y: gy }
}

const weightedMedian = (values: number[], weights: number[]) => {
  const order = values.map((_, i) => i).sort((a, b) => values[a]! - values[b]!)
  const total = weights.reduce((sum, weight) => sum + weight, 0)
  let seen = 0
  for (const i of order) {
    seen += weights[i]!
    if (seen >= total / 2) return values[i]!
  }
  return values[order.at(-1)!]!
}

const flowOf = (
  before: Grey[],
  after: Grey[],
  points: Point[],
  around?: { centre: Point; spread: number }
) => {
  const moves: Array<{ from: Point; by: Point }> = []
  for (const from of points) {
    const forward = trackOne(before, after, from, { x: 0, y: 0 })
    if (!forward) continue
    const there = { x: from.x + forward.x, y: from.y + forward.y }
    const backward = trackOne(after, before, there, { x: 0, y: 0 })
    if (!backward) continue
    if (Math.hypot(forward.x + backward.x, forward.y + backward.y) > BACK_ERROR) continue
    moves.push({ from, by: forward })
  }
  if (moves.length < 4) return { moves, by: null, scale: 1 }
  const weights = moves.map((one) =>
    around
      ? Math.exp(
          -((one.from.x - around.centre.x) ** 2 + (one.from.y - around.centre.y) ** 2) /
            (2 * around.spread ** 2)
        )
      : 1
  )
  const total = weights.reduce((sum, weight) => sum + weight, 0)
  const by = {
    x: weightedMedian(
      moves.map((one) => one.by.x),
      weights
    ),
    y: weightedMedian(
      moves.map((one) => one.by.y),
      weights
    )
  }
  const middle = {
    x: moves.reduce((sum, one, i) => sum + one.from.x * weights[i]!, 0) / total,
    y: moves.reduce((sum, one, i) => sum + one.from.y * weights[i]!, 0) / total
  }
  const fit = (keep: boolean[]) => {
    let [along, squares] = [0, 0]
    moves.forEach((one, i) => {
      if (!keep[i]) return
      const [px, py] = [one.from.x - middle.x, one.from.y - middle.y]
      const [dx, dy] = [one.by.x - by.x, one.by.y - by.y]
      along += weights[i]! * (px * dx + py * dy)
      squares += weights[i]! * (px * px + py * py)
    })
    return squares > 4 ? along / squares : 0
  }
  const first = fit(moves.map(() => true))
  const misses = moves.map((one) => {
    const [px, py] = [one.from.x - middle.x, one.from.y - middle.y]
    return Math.hypot(one.by.x - by.x - first * px, one.by.y - by.y - first * py)
  })
  const limit = [...misses].sort((a, b) => a - b)[Math.floor(misses.length * 0.7)]!
  const growth = fit(misses.map((miss) => miss <= limit))
  const scale = Math.min(1.15, Math.max(0.87, 1 + growth))
  return { moves, by, scale }
}

export { corners, flowOf, pyramidOf }
export type { Grey, Point }
