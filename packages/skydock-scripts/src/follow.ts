import { spawn } from 'node:child_process'
import { corners, flowOf, pyramidOf } from './flow'
import type { Grey } from './flow'
import { smoothPath } from './recentre'
import { lookingAt } from './sphere'
import { ffmpegPath } from './utils'

const WIDTH = 1536
const HEIGHT = 768
const STEP = 0.05
const VIEW = 120
const LEAST_FOV = 14
const MOST_FOV = 90
const BOX_SHARE = 0.3
const REACH = 40
const LEAST_SURE = 0.6
const CERTAIN = 0.8
const MOST_MISSED = 10
const RECENT = 0.5
const RAD = Math.PI / 180

type Spot = { yaw: number; pitch: number }

type Followed = { start: number; end: number; keys: Array<{ at: number } & Spot> }

const sampledRadians = (frame: Uint8Array, lon: number, lat: number) => {
  const x = ((((lon / (2 * Math.PI) + 0.5) * WIDTH - 0.5) % WIDTH) + WIDTH) % WIDTH
  const y = Math.min(HEIGHT - 1, Math.max(0, (0.5 - lat / Math.PI) * HEIGHT - 0.5))
  const [x0, y0] = [Math.floor(x), Math.floor(y)]
  const [x1, y1] = [x0 + 1 >= WIDTH ? 0 : x0 + 1, Math.min(HEIGHT - 1, y0 + 1)]
  const [fx, fy] = [x - x0, y - y0]
  const [r0, r1] = [y0 * WIDTH, y1 * WIDTH]
  return (
    (frame[r0 + x0]! * (1 - fx) + frame[r0 + x1]! * fx) * (1 - fy) +
    (frame[r1 + x0]! * (1 - fx) + frame[r1 + x1]! * fx) * fy
  )
}

const viewOf = (frame: Uint8Array, at: Spot, fov: number) => {
  const view = new Float32Array(VIEW * VIEW)
  const reach = Math.tan((fov / 2) * RAD)
  const [sp, cp] = [Math.sin(at.pitch * RAD), Math.cos(at.pitch * RAD)]
  const [sy, cy] = [Math.sin(at.yaw * RAD), Math.cos(at.yaw * RAD)]
  for (let py = 0; py < VIEW; py++) {
    const vy = (1 - ((py + 0.5) / VIEW) * 2) * reach
    const [qy, qz] = [vy * cp + sp, -vy * sp + cp]
    for (let px = 0; px < VIEW; px++) {
      const vx = (((px + 0.5) / VIEW) * 2 - 1) * reach
      const [wx, wz] = [vx * cy + qz * sy, -vx * sy + qz * cy]
      const lon = Math.atan2(wx, wz)
      const lat = Math.atan2(qy, Math.hypot(wx, wz))
      view[py * VIEW + px] = sampledRadians(frame, lon, lat)
    }
  }
  return view
}

const patchOf = (view: Float32Array, size: number, turn = 0) => {
  const patch = new Float32Array(size * size)
  const centre = VIEW / 2
  const [cos, sin] = [Math.cos(turn * RAD), Math.sin(turn * RAD)]
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const [dx, dy] = [x + 0.5 - size / 2, y + 0.5 - size / 2]
      const [sx, sy] = [centre + dx * cos - dy * sin - 0.5, centre + dx * sin + dy * cos - 0.5]
      const [x0, y0] = [Math.floor(sx), Math.floor(sy)]
      const [fx, fy] = [sx - x0, sy - y0]
      const at = (px: number, py: number) =>
        view[Math.min(VIEW - 1, Math.max(0, py)) * VIEW + Math.min(VIEW - 1, Math.max(0, px))]!
      patch[y * size + x] =
        (at(x0, y0) * (1 - fx) + at(x0 + 1, y0) * fx) * (1 - fy) +
        (at(x0, y0 + 1) * (1 - fx) + at(x0 + 1, y0 + 1) * fx) * fy
    }
  return patch
}

const normalised = (patch: Float32Array) => {
  let sum = 0
  for (const value of patch) sum += value
  const mean = sum / patch.length
  let energy = 0
  const centred = patch.map((value) => {
    energy += (value - mean) ** 2
    return value - mean
  })
  return { centred, norm: Math.sqrt(energy) }
}

const scoreAt = (
  view: Float32Array,
  wanted: { centred: Float32Array; norm: number },
  size: number,
  dx: number,
  dy: number
) => {
  const from = Math.floor((VIEW - size) / 2)
  let [sum, squares, dot] = [0, 0, 0]
  for (let y = 0; y < size; y++) {
    const row = (from + dy + y) * VIEW + from + dx
    const own = y * size
    for (let x = 0; x < size; x++) {
      const value = view[row + x]!
      sum += value
      squares += value * value
      dot += wanted.centred[own + x]! * value
    }
  }
  const count = size * size
  const norm = Math.sqrt(Math.max(0, squares - (sum * sum) / count))
  if (norm < 1e-3 || wanted.norm < 1e-3) return -1
  return dot / (wanted.norm * norm)
}

const matched = (view: Float32Array, template: Float32Array, size: number) => {
  const wanted = normalised(template)
  const reach = Math.min(REACH, Math.floor((VIEW - size) / 2))
  let best = { score: -1, dx: 0, dy: 0 }
  for (let dy = -reach; dy <= reach; dy += 2)
    for (let dx = -reach; dx <= reach; dx += 2) {
      const score = scoreAt(view, wanted, size, dx, dy)
      if (score > best.score) best = { score, dx, dy }
    }
  const [cx, cy] = [best.dx, best.dy]
  for (let dy = cy - 1; dy <= cy + 1; dy++)
    for (let dx = cx - 1; dx <= cx + 1; dx++) {
      if (Math.abs(dx) > reach || Math.abs(dy) > reach) continue
      const score = scoreAt(view, wanted, size, dx, dy)
      if (score > best.score) best = { score, dx, dy }
    }
  return best
}

const TURNS = [-6, -3, 0, 3, 6]

const SURE_FLOW = 0.35
const STILL_IT = 0.3
const FEWEST = 6
const POINTS = 60

const greyOf = (view: Float32Array): Grey => ({ data: view, width: VIEW, height: VIEW })

const trackFrames = async ({
  frames,
  start,
  at,
  size,
  step = STEP,
  stopped,
  hold,
  onStep
}: {
  frames: AsyncIterable<Uint8Array>
  start: number
  at: Spot
  size: number
  step?: number
  stopped?: () => boolean
  hold?: () => Promise<void> | undefined
  onStep?: (found: Spot & { at: number; score: number }) => void
}) => {
  const patch = Math.round(VIEW * BOX_SHARE * 0.8)
  const box = VIEW * BOX_SHARE
  const fovFor = (degrees: number) => Math.max(LEAST_FOV, Math.min(MOST_FOV, degrees / BOX_SHARE))
  let partSize = Math.min(MOST_FOV * BOX_SHARE, Math.max(1.5, size))
  let fov = fovFor(partSize)
  const keys: Followed['keys'] = []
  let spot = at
  let speed = { yaw: 0, pitch: 0 }
  let anchorView: Float32Array | null = null
  let recent: Float32Array | null = null
  let previous: Uint8Array | null = null
  let missed = 0
  let turn = 0
  let score = 1
  let index = 0
  let stoppedBecause: 'lost' | 'asked' | 'ended' = 'ended'
  const move = (from: Spot, dx: number, dy: number): Spot => {
    const moved = lookingAt(
      dx / (VIEW / 2),
      -dy / (VIEW / 2),
      { yaw: from.yaw, pitch: from.pitch, roll: 0, fov },
      1
    )
    return { yaw: moved.lon, pitch: Math.max(-89, Math.min(89, moved.lat)) }
  }
  for await (const frame of frames) {
    if (!anchorView || !previous) {
      anchorView = viewOf(frame, spot, fov)
      recent = patchOf(anchorView, patch)
    } else {
      const ahead =
        missed > 0
          ? {
              yaw: ((spot.yaw + speed.yaw + 540) % 360) - 180,
              pitch: Math.max(-89, Math.min(89, spot.pitch + speed.pitch))
            }
          : spot
      const before = pyramidOf(greyOf(viewOf(previous, ahead, fov)))
      const view = viewOf(frame, ahead, fov)
      const after = pyramidOf(greyOf(view))
      const points = corners(before[0]!, { x: VIEW / 2, y: VIEW / 2, size: box }, POINTS)
      const flow =
        points.length >= FEWEST
          ? flowOf(before, after, points, {
              centre: { x: VIEW / 2, y: VIEW / 2 },
              spread: box / 2.2
            })
          : null
      const kept = flow && flow.by ? flow.moves.length / points.length : 0
      let next: Spot | null = null
      let byFlow = false
      const looksLike = (dx: number, dy: number) => {
        const [ox, oy] = [Math.round(dx), Math.round(dy)]
        if (Math.abs(ox) > REACH || Math.abs(oy) > REACH) return -1
        return scoreAt(view, normalised(recent!), patch, ox, oy)
      }
      const appearance =
        flow && flow.by && flow.moves.length >= FEWEST && kept >= SURE_FLOW
          ? looksLike(flow.by.x, flow.by.y)
          : -1
      if (appearance >= STILL_IT) {
        next = move(ahead, flow!.by!.x, flow!.by!.y)
        byFlow = true
        partSize = Math.min(MOST_FOV * BOX_SHARE, Math.max(1.5, partSize * flow!.scale))
        fov = fovFor(partSize)
        score = appearance
      } else {
        let found = { score: -1, dx: 0, dy: 0, turn }
        for (const by of TURNS) {
          const tried = matched(view, patchOf(anchorView, patch, turn + by), patch)
          if (tried.score > found.score) found = { ...tried, turn: turn + by }
        }
        const lately = matched(view, recent!, patch)
        if (lately.score > found.score + 0.05) found = { ...lately, turn }
        score = found.score
        if (found.score >= LEAST_SURE) {
          turn = found.turn
          next = move(ahead, found.dx, found.dy)
        }
      }
      if (!next) {
        missed++
        if (missed > MOST_MISSED) {
          stoppedBecause = 'lost'
          break
        }
        spot = ahead
        speed = { yaw: speed.yaw * 0.8, pitch: speed.pitch * 0.8 }
      } else {
        missed = 0
        speed = {
          yaw: (((next.yaw - spot.yaw + 540) % 360) - 180) * 0.5 + speed.yaw * 0.5,
          pitch: (next.pitch - spot.pitch) * 0.5 + speed.pitch * 0.5
        }
        spot = next
        if (score >= CERTAIN || byFlow) {
          const fresh = patchOf(viewOf(frame, spot, fov), patch)
          recent = recent!.map((value, i) => value * (1 - RECENT) + fresh[i]! * RECENT)
        }
      }
    }
    previous = frame
    const key = { at: Number((start + index * step).toFixed(3)), yaw: spot.yaw, pitch: spot.pitch }
    keys.push(key)
    onStep?.({ ...key, score })
    index++
    await hold?.()
    if (stopped?.()) {
      stoppedBecause = 'asked'
      break
    }
  }
  const guessed = stoppedBecause === 'lost' ? missed - 1 : missed
  if (guessed > 0) keys.splice(keys.length - Math.min(guessed, keys.length))
  return { keys, stoppedBecause }
}

async function* framesOf(src: string, start: number, seconds: number | null, signal?: AbortSignal) {
  const ffmpeg = spawn(
    await ffmpegPath(),
    [
      '-v',
      'error',
      '-ss',
      String(start),
      ...(seconds !== null ? ['-t', String(seconds)] : []),
      '-i',
      src,
      '-an',
      '-vf',
      `fps=${1 / STEP},scale=${WIDTH}:${HEIGHT},format=gray`,
      '-f',
      'rawvideo',
      '-'
    ],
    { stdio: ['ignore', 'pipe', 'ignore'] }
  )
  signal?.addEventListener('abort', () => ffmpeg.kill('SIGKILL'), { once: true })
  const size = WIDTH * HEIGHT
  let held = Buffer.alloc(0)
  try {
    for await (const chunk of ffmpeg.stdout) {
      held = Buffer.concat([held, chunk as Buffer])
      while (held.length >= size) {
        yield new Uint8Array(held.subarray(0, size))
        held = held.subarray(size)
      }
    }
  } finally {
    ffmpeg.kill('SIGKILL')
  }
}

const followIn = async ({
  src,
  start,
  end,
  at,
  size,
  signal,
  hold,
  onStep
}: {
  src: string
  start: number
  end: number | null
  at: Spot
  size: number
  signal?: AbortSignal
  hold?: () => Promise<void> | undefined
  onStep?: (found: Spot & { at: number; score: number }) => void
}) => {
  const found = await trackFrames({
    frames: framesOf(src, start, end === null ? null : end - start, signal),
    start,
    at,
    size,
    stopped: () => signal?.aborted ?? false,
    hold,
    onStep
  })
  const last = found.keys.at(-1)?.at ?? start
  return {
    follow: found.keys.length > 1 ? { start, end: last, keys: smoothPath(found.keys) } : null,
    stoppedBecause: found.stoppedBecause
  }
}

export { followIn, trackFrames, WIDTH as FOLLOW_WIDTH, HEIGHT as FOLLOW_HEIGHT }
export type { Followed, Spot }
