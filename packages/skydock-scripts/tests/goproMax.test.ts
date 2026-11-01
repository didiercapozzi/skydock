import { execFileSync } from 'node:child_process'
import * as fs from 'node:fs'
import * as path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { goproMaxShape, stitchGoProMax } from '../src/goproMax'
import { createTmpDir } from './fixtures'

let dir: string

beforeEach(() => {
  dir = createTmpDir('skydock-max-')
  execFileSync('ffmpeg', [
    '-v',
    'error',
    '-y',
    '-f',
    'lavfi',
    '-i',
    'testsrc=s=4096x1344:d=1:r=10',
    '-f',
    'lavfi',
    '-i',
    'testsrc2=s=4096x1344:d=1:r=10',
    '-f',
    'lavfi',
    '-i',
    'sine=d=1',
    '-map',
    '0',
    '-map',
    '1',
    '-map',
    '2',
    '-c:v',
    'libx264',
    '-c:a',
    'aac',
    path.join(dir, 'GS000001.360.mp4')
  ])
})

afterEach(() => fs.rmSync(dir, { recursive: true, force: true }))

describe('a GoPro Max film, two lens strips in one file', () => {
  it('is known by its two strips of the same size, and not when there is only one picture', async () => {
    expect(await goproMaxShape(path.join(dir, 'GS000001.360.mp4'))).toEqual({
      width: 4096,
      height: 1344,
      seconds: expect.closeTo(1, 0)
    })
    execFileSync('ffmpeg', [
      '-v',
      'error',
      '-y',
      '-f',
      'lavfi',
      '-i',
      'testsrc=s=320x240:d=1:r=10',
      path.join(dir, 'plain.mp4')
    ])
    expect(await goproMaxShape(path.join(dir, 'plain.mp4'))).toBeNull()
  })

  it('is stitched into one flat 2:1 picture that keeps the sound', async () => {
    const out = path.join(dir, 'flat.mp4')
    const percents: number[] = []
    const ran = await stitchGoProMax({
      src: path.join(dir, 'GS000001.360.mp4'),
      dest: out,
      width: 4096,
      height: 1344,
      seconds: 1,
      onPercent: (percent) => percents.push(percent)
    })

    expect(ran.ok).toBe(true)
    const seen = execFileSync('ffprobe', [
      '-v',
      'error',
      '-show_entries',
      'stream=codec_type,width,height',
      '-of',
      'csv=p=0',
      out
    ])
      .toString()
      .trim()
      .split('\n')
    expect(seen).toEqual(['video,4096,2048', 'audio'])
  })
})
