import { execFileSync } from 'node:child_process'
import * as fs from 'node:fs'
import * as path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { lookingAt } from '../src/sphere'
import { createTmpDir } from './fixtures'

let dir: string

beforeEach(() => {
  dir = createTmpDir('skydock-sphere-')
  execFileSync('ffmpeg', [
    '-v',
    'error',
    '-y',
    '-f',
    'lavfi',
    '-i',
    "color=c=black:s=720x360:r=1:d=1,format=rgb24,geq=r='X*255/720':g='Y*255/360':b=0",
    '-frames:v',
    '1',
    path.join(dir, 'where.png')
  ])
})

afterEach(() => fs.rmSync(dir, { recursive: true, force: true }))

describe('where the virtual camera looks, in the sphere of a 360 video', () => {
  it('is the centre of the picture straight ahead, and the sides of the picture by half the field of view', () => {
    const camera = { yaw: 0, pitch: 0, roll: 0, fov: 90 }

    expect(lookingAt(0, 0, camera, 16 / 9)).toEqual({ lon: 0, lat: 0 })
    expect(lookingAt(1, 0, camera, 16 / 9).lon).toBeCloseTo(45)
    expect(lookingAt(-1, 0, camera, 16 / 9).lon).toBeCloseTo(-45)
    expect(lookingAt(0, 0, { ...camera, yaw: 120 }, 16 / 9).lon).toBeCloseTo(120)
    expect(lookingAt(0, 0, { ...camera, pitch: 30 }, 16 / 9).lat).toBeCloseTo(30)
  })

  it('is what ffmpeg shows for the same camera, over the whole picture, when the sphere says where each pixel is', () => {
    const [width, height] = [64, 36]
    const cameras = [
      { yaw: 30, pitch: 0, roll: 0, fov: 90 },
      { yaw: 0, pitch: 25, roll: 0, fov: 90 },
      { yaw: 0, pitch: 0, roll: 20, fov: 90 },
      { yaw: 40, pitch: 20, roll: 0, fov: 80 },
      { yaw: 40, pitch: 20, roll: 15, fov: 100 },
      { yaw: -70, pitch: -30, roll: 25, fov: 70 },
      { yaw: 10, pitch: 40, roll: -20, fov: 110 }
    ]
    let worst = 0
    let total = 0
    let count = 0

    for (const camera of cameras) {
      const vertical =
        (2 * Math.atan(Math.tan((camera.fov / 2) * (Math.PI / 180)) * (height / width)) * 180) /
        Math.PI
      execFileSync('ffmpeg', [
        '-v',
        'error',
        '-y',
        '-i',
        path.join(dir, 'where.png'),
        '-vf',
        `v360=input=e:output=flat:interp=line:w=${width}:h=${height}:yaw=${camera.yaw}:pitch=${camera.pitch}:roll=${camera.roll}:h_fov=${camera.fov}:v_fov=${vertical},format=rgb24`,
        '-frames:v',
        '1',
        '-f',
        'rawvideo',
        '-pix_fmt',
        'rgb24',
        path.join(dir, 'view.raw')
      ])
      const seen = fs.readFileSync(path.join(dir, 'view.raw'))
      for (let py = 2; py < height; py += 8)
        for (let px = 2; px < width; px += 10) {
          const at = (py * width + px) * 3
          const real = { lon: (seen[at]! / 255) * 360 - 180, lat: 90 - (seen[at + 1]! / 255) * 180 }
          const here = lookingAt(
            ((px + 0.5) / width) * 2 - 1,
            1 - ((py + 0.5) / height) * 2,
            camera,
            width / height
          )
          const across = Math.abs(here.lon - real.lon)
          const miss = Math.min(across, 360 - across) + Math.abs(here.lat - real.lat)
          worst = Math.max(worst, miss)
          total += miss
          count++
        }
    }

    expect(total / count).toBeLessThan(2.5)
    expect(worst).toBeLessThan(8)
  })
})
