// @vitest-environment node
import { execFileSync } from 'node:child_process'
import * as fs from 'node:fs'
import * as path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { cameraAt, filmEditSchema } from '../src/filmEditShape'
import type { EditClip, EditSource, FilmEdit } from '../src/filmEditShape'
import { filmArgs, reframeCommands } from '../src/filmRender'
import { rgbAt } from './ffmpegFixtures'
import { createTmpDir } from './fixtures'

let dir: string

const key = (
  at: number,
  yaw: number,
  more: Partial<{ pitch: number; roll: number; fov: number }> = {}
) => ({
  at,
  yaw,
  pitch: 0,
  roll: 0,
  fov: 90,
  ...more
})

const clip = (keys: ReturnType<typeof key>[], more: Partial<EditClip> = {}): EditClip => ({
  id: 'clip-1',
  name: 'sphere.mp4',
  start: 0,
  end: 2,
  sound: false,
  reframe: { keys },
  ...more
})

const film = (clips: EditClip[]): FilmEdit => ({
  version: 1,
  clips,
  music: [],
  texts: [],
  underSound: 0.15
})

describe('where the virtual camera is in a 360 clip', () => {
  it('stays where the only key puts it, and holds the first key before it and the last key after it', () => {
    expect(cameraAt([key(1, 30, { pitch: 10 })], 5)).toEqual({
      yaw: 30,
      pitch: 10,
      roll: 0,
      fov: 90
    })
    const keys = [key(1, 10), key(3, 50)]
    expect(cameraAt(keys, 0).yaw).toBe(10)
    expect(cameraAt(keys, 9).yaw).toBe(50)
  })

  it('moves in a straight line between two keys, however they were listed', () => {
    const keys = [key(3, 50, { fov: 60 }), key(1, 10, { pitch: -20 })]

    expect(cameraAt(keys, 2)).toEqual({ yaw: 30, pitch: -10, roll: 0, fov: 75 })
  })

  it('turns the short way round the circle, through 180 and not back across 0, and by increasing yaw when both ways are as short', () => {
    const keys = [key(0, 170), key(2, -170)]

    expect(Math.abs(cameraAt(keys, 1).yaw)).toBeCloseTo(180)
    expect(cameraAt(keys, 0.5).yaw).toBeCloseTo(175)
    expect(cameraAt(keys, 1.5).yaw).toBeCloseTo(-175)
    expect(cameraAt([key(0, -90), key(2, 90)], 0.5).yaw).toBeCloseTo(-45)
  })
})

describe('a 360 clip in the saved edit', () => {
  it('has keys with a time, a direction, a roll and a field of view, from one to a few hundred', () => {
    expect(filmEditSchema.safeParse(film([clip([key(0, 0)])])).success).toBe(true)
    expect(filmEditSchema.safeParse(film([clip([])])).success).toBe(false)
    expect(filmEditSchema.safeParse(film([clip([key(0, 200)])])).success).toBe(false)
    expect(filmEditSchema.safeParse(film([clip([key(0, 0, { pitch: 95 })])])).success).toBe(false)
    expect(filmEditSchema.safeParse(film([clip([key(0, 0, { fov: 10 })])])).success).toBe(false)
    expect(filmEditSchema.safeParse(film([clip([key(-1, 0)])])).success).toBe(false)
  })
})

describe('the commands that move the camera while a clip is made', () => {
  const where = (text: string, name: string) => {
    let total = 0
    return text
      .trim()
      .split('\n')
      .map((line) => {
        total += Number(new RegExp(`v360 ${name} (-?[\\d.]+)`).exec(line)![1])
        return total
      })
  }

  it('turn the camera by how much it moves at each image, as the filter takes them, from its first image', () => {
    const text = reframeCommands(clip([key(0, 0), key(2, 90)]), {
      fps: 10,
      width: 1920,
      height: 1080
    })
    const lines = text.trim().split('\n')

    expect(lines).toHaveLength(21)
    expect(lines[0]).toMatch(
      /^0 v360 yaw 0, v360 pitch 0, v360 roll 0, v360 h_fov 90, v360 v_fov [\d.]+;$/
    )
    expect(lines[1]).toMatch(/^0\.1 v360 yaw 4\.5,/)
    expect(where(text, 'yaw')[10]).toBeCloseTo(45)
    expect(where(text, 'yaw')[20]).toBeCloseTo(90)
  })

  it('end up where the keys say, through 180 when that is the short way, without drifting with the rounding', () => {
    const text = reframeCommands(
      clip([key(0, 170, { pitch: 10 }), key(20, -170, { pitch: -30 })], { end: 20 }),
      {
        fps: 30,
        width: 1920,
        height: 1080
      }
    )

    expect(where(text, 'yaw').at(-1)).toBeCloseTo(20, 1)
    expect(where(text, 'pitch').at(-1)).toBeCloseTo(-40, 1)
    expect(Math.min(...where(text, 'yaw'))).toBeGreaterThanOrEqual(0)
  })

  it('follow the clip’s own part and speed: a key is at a moment of the file, not of the film', () => {
    const text = reframeCommands(clip([key(4, 0), key(6, 40)], { start: 4, end: 6, speed: 2 }), {
      fps: 10,
      width: 1920,
      height: 1080
    })

    expect(text.trim().split('\n')).toHaveLength(11)
    expect(where(text, 'yaw')[5]).toBeCloseTo(20)
    expect(where(text, 'yaw')[10]).toBeCloseTo(40)
  })

  it('keep the vertical field of view in the film’s shape, whatever the horizontal one, and say it as it is, not as a change', () => {
    const wide = reframeCommands(clip([key(0, 0, { fov: 120 })]), {
      fps: 1,
      width: 1920,
      height: 1080
    })
    const narrow = reframeCommands(clip([key(0, 0, { fov: 60 })]), {
      fps: 1,
      width: 1920,
      height: 1080
    })
    const vertical = (text: string) => Number(/v_fov ([\d.]+)/.exec(text)![1])

    expect(vertical(wide)).toBeGreaterThan(vertical(narrow))
    expect(vertical(narrow)).toBeCloseTo(
      (2 * Math.atan(Math.tan((60 / 2) * (Math.PI / 180)) * (1080 / 1920)) * 180) / Math.PI,
      1
    )
    expect(/h_fov 60;?,/.test(narrow)).toBe(true)
  })
})

describe('a 360 clip rendered', () => {
  beforeEach(() => {
    dir = createTmpDir('skydock-reframe-')
    execFileSync('ffmpeg', [
      '-y',
      '-loglevel',
      'error',
      '-f',
      'lavfi',
      '-i',
      'color=c=red:s=320x360:r=25:d=3',
      '-f',
      'lavfi',
      '-i',
      'color=c=blue:s=320x360:r=25:d=3',
      '-filter_complex',
      '[0:v][1:v]hstack[v]',
      '-map',
      '[v]',
      '-c:v',
      'libx264',
      '-pix_fmt',
      'yuv420p',
      path.join(dir, 'sphere.mp4')
    ])
  })

  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }))

  it('shows what the camera looks at, turning from one half of the sphere to the other', () => {
    const edit = film([clip([key(0, -90), key(2, 90)], { end: 3 })])
    const source: EditSource = {
      name: 'sphere.mp4',
      path: path.join(dir, 'sphere.mp4'),
      play: '',
      seconds: 3,
      sound: false,
      marks: []
    }
    const out = path.join(dir, 'film.mp4')
    const commands = path.join(dir, 'clip-1.cmd')
    fs.writeFileSync(
      commands,
      reframeCommands(edit.clips[0]!, { fps: 25, width: 320, height: 180 })
    )

    execFileSync('ffmpeg', [
      '-loglevel',
      'error',
      ...filmArgs({
        edit,
        sources: new Map([['sphere.mp4', source]]),
        music: new Map(),
        width: 320,
        height: 180,
        fonts: {},
        textFileOf: () => path.join(dir, 'none.txt'),
        commandsFileOf: () => commands,
        out
      })
    ])

    const first = rgbAt(out, { at: 0.1, filter: 'crop=2:2:160:90' })
    const last = rgbAt(out, { at: 2.7, filter: 'crop=2:2:160:90' })
    const tint = (c: { r: number; b: number }) =>
      c.r > 200 && c.b < 60 ? 'red' : c.b > 200 && c.r < 60 ? 'blue' : 'mixed'
    expect([tint(first), tint(last)].sort()).toEqual(['blue', 'red'])
  })

  it('is refused with the reason when the file for the camera is not given', () => {
    const edit = film([clip([key(0, 0)])])

    expect(() =>
      filmArgs({
        edit,
        sources: new Map([
          [
            'sphere.mp4',
            {
              name: 'sphere.mp4',
              path: '/o/sphere.mp4',
              play: '',
              seconds: 3,
              sound: false,
              marks: []
            }
          ]
        ]),
        music: new Map(),
        width: 320,
        height: 180,
        fonts: {},
        textFileOf: () => '/tmp/none.txt',
        out: '/out/f.mp4'
      })
    ).toThrow(/camera/)
  })
})
