// @vitest-environment node
import { execFileSync } from 'node:child_process'
import * as fs from 'node:fs'
import * as path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { cameraWith, DEFAULT_FPS } from '../src/filmEditShape'
import type { EditSource, FilmEdit } from '../src/filmEditShape'
import { filmArgs, reframeCommands } from '../src/filmRender'
import { lookingAt } from '../src/sphere'
import { createTmpDir } from './fixtures'

let dir: string

const WIDTH = 320
const HEIGHT = 180

beforeEach(() => {
  dir = createTmpDir('skydock-reframe-path-')
  execFileSync('ffmpeg', [
    '-v',
    'error',
    '-y',
    '-f',
    'lavfi',
    '-i',
    "color=c=black:s=720x360:r=25:d=3,format=rgb24,geq=r='X*255/720':g='Y*255/360':b=0,scale=out_color_matrix=bt709:out_range=tv,format=yuv444p",
    '-c:v',
    'libx264',
    '-crf',
    '8',
    '-colorspace',
    'bt709',
    '-color_primaries',
    'bt709',
    '-color_trc',
    'bt709',
    '-color_range',
    'tv',
    path.join(dir, 'where.mp4')
  ])
})

afterEach(() => fs.rmSync(dir, { recursive: true, force: true }))

const frameAt = (file: string, index: number) =>
  execFileSync(
    'ffmpeg',
    [
      '-v',
      'error',
      '-i',
      file,
      '-vf',
      `select=eq(n\\,${index}),format=rgb24`,
      '-frames:v',
      '1',
      '-f',
      'rawvideo',
      '-'
    ],
    { maxBuffer: 10_000_000 }
  )

type Key = { at: number; yaw: number; pitch: number; roll: number; fov: number }

const START = 0.5

const measure = (
  keys: Key[],
  follow?: { start: number; end: number; keys: Array<{ at: number; yaw: number; pitch: number }> }
) => {
  const edit: FilmEdit = {
    version: 1,
    clips: [
      {
        id: 'clip-1',
        name: 'where.mp4',
        start: START,
        end: 2.5,
        sound: false,
        reframe: { keys },
        ...(follow ? { follow } : {})
      }
    ],
    music: [],
    texts: [],
    underSound: 0.15
  }
  const source: EditSource = {
    name: 'where.mp4',
    path: path.join(dir, 'where.mp4'),
    play: '',
    seconds: 3,
    sound: false,
    marks: []
  }
  const render = (film: FilmEdit, out: string, commands?: string) =>
    execFileSync('ffmpeg', [
      '-loglevel',
      'error',
      ...filmArgs({
        edit: film,
        sources: new Map([['where.mp4', source]]),
        music: new Map(),
        width: WIDTH,
        height: HEIGHT,
        fonts: {},
        textFileOf: () => path.join(dir, 'none.txt'),
        ...(commands ? { commandsFileOf: () => commands } : {}),
        out
      })
    ])
  const commands = path.join(dir, 'clip-1.cmd')
  fs.writeFileSync(
    commands,
    reframeCommands(edit.clips[0]!, { fps: DEFAULT_FPS, width: WIDTH, height: HEIGHT })
  )
  const out = path.join(dir, 'film.mp4')
  render(edit, out, commands)
  const flat = path.join(dir, 'flat.mp4')
  render({ ...edit, clips: [{ ...edit.clips[0]!, start: 0, end: 1, reframe: undefined }] }, flat)

  const plain = frameAt(flat, 0)
  const bias = [0, 0]
  let samples = 0
  for (let py = 10; py < 170; py += 40)
    for (let px = 10; px < WIDTH; px += 50) {
      const at = (py * WIDTH + px) * 3
      bias[0]! += plain[at]! - ((px + 0.5) / WIDTH) * 255
      bias[1]! += plain[at + 1]! - ((py - 10 + 0.5) / 160) * 255
      samples++
    }
  const [biasLon, biasLat] = [bias[0]! / samples, bias[1]! / samples]

  return [0.1, 0.5, 0.9, 1.3, 1.7, 1.9].map((second) => {
    const index = Math.round(second * DEFAULT_FPS)
    const seen = frameAt(out, index)
    const camera = cameraWith({ keys }, follow, START + index / DEFAULT_FPS)
    let total = 0
    let worst = 0
    let count = 0
    for (let py = 10; py < HEIGHT; py += 40)
      for (let px = 10; px < WIDTH; px += 50) {
        const at = (py * WIDTH + px) * 3
        const real = {
          lon: ((seen[at]! - biasLon) / 255) * 360 - 180,
          lat: 90 - ((seen[at + 1]! - biasLat) / 255) * 180
        }
        const here = lookingAt(
          ((px + 0.5) / WIDTH) * 2 - 1,
          1 - ((py + 0.5) / HEIGHT) * 2,
          camera,
          WIDTH / HEIGHT
        )
        if (Math.abs(here.lon) > 172) continue
        const across = Math.abs(here.lon - real.lon)
        const miss = Math.min(across, 360 - across) + Math.abs(here.lat - real.lat)
        worst = Math.max(worst, miss)
        total += miss
        count++
      }
    return { second, mean: total / count, worst }
  })
}

describe('the camera of a rendered 360 clip', () => {
  it('looks at the same place of the sphere, frame after frame, as the preview’s camera does at that moment, with the turn, the tilt, the zoom, the glide and the trim all moving at once', () => {
    const found = measure([
      { at: 1, yaw: -40, pitch: 10, roll: 0, fov: 100 },
      { at: 3, yaw: 50, pitch: -20, roll: 25, fov: 70 }
    ])

    for (const { mean, worst } of found) {
      expect(mean).toBeLessThan(3.5)
      expect(worst).toBeLessThan(10)
    }
  })

  it('turns the same way through 180 as the preview’s camera does', () => {
    const found = measure([
      { at: 1, yaw: 150, pitch: 0, roll: 0, fov: 90 },
      { at: 3, yaw: -150, pitch: 15, roll: -20, fov: 80 }
    ])

    for (const { mean, worst } of found) {
      expect(mean).toBeLessThan(3.5)
      expect(worst).toBeLessThan(10)
    }
  })

  it('follows a followed part, frame after frame, as the preview does', () => {
    const found = measure([{ at: 0, yaw: 0, pitch: 0, roll: 5, fov: 90 }], {
      start: 0.8,
      end: 2.45,
      keys: [
        { at: 0.8, yaw: -50, pitch: 10 },
        { at: 1.6, yaw: 20, pitch: -15 },
        { at: 2.45, yaw: 60, pitch: 5 }
      ]
    })

    for (const { mean, worst } of found) {
      expect(mean).toBeLessThan(3.5)
      expect(worst).toBeLessThan(10)
    }
  })
})
