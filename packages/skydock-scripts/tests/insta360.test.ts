import { execFileSync } from 'node:child_process'
import * as fs from 'node:fs'
import * as path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { isDroppable } from '../src/constants'
import { lensesIn } from '../src/insta360'
import { clockIn, isSecondLens, otherLensOf } from '../src/insta360Name'
import { flatten360 } from '../src/raw360'
import { createTmpDir } from './fixtures'
import { likenessToSphere, makeInsv, SIDE } from './insvFixtures'

const JOINING_MS = 60_000

const NAME = 'VID_20260801_103000_00_001.insv'

let dir: string

beforeEach(() => {
  dir = createTmpDir('skydock-insv-')
})

afterEach(() => fs.rmSync(dir, { recursive: true, force: true }))

const flattened = async (films: string[], percents: number[] = []) => {
  const dest = path.join(dir, 'flat.mp4')
  await flatten360({ name: NAME, films, dest, onPercent: (percent) => percents.push(percent) })
  return dest
}

const pictureOf = (film: string) =>
  execFileSync('ffprobe', [
    ...['-v', 'error', '-show_entries', 'stream=codec_type,width,height', '-of', 'csv=p=0', film]
  ])
    .toString()
    .trim()
    .split('\n')

describe('an Insta360 film, the two round pictures of its lenses', () => {
  it.each(['tracks', 'halves', 'files'] as const)(
    'is joined into the sphere the camera stood in, with its sound (%s)',
    async (layout) => {
      const flat = await flattened(makeInsv(dir, NAME, { layout }))

      expect(pictureOf(flat)).toEqual(['video,4096,2048', 'audio'])
      expect(likenessToSphere(flat)).toBeGreaterThan(28)
    },
    JOINING_MS
  )

  it(
    'is joined with the place and size of the round pictures that the camera wrote in it',
    async () => {
      const seen = {
        first: { fov: 196, right: 12, down: -8 },
        second: { fov: 196, right: -10, down: 6 }
      }
      const radius = (95 * SIDE) / 196
      const parameters = [
        2,
        ...[radius, SIDE / 2 + 12, SIDE / 2 - 8, 0, 0, 90],
        ...[radius, SIDE + SIDE / 2 - 10, SIDE / 2 + 6, 0, 0, 90],
        ...[SIDE * 2, SIDE, 1]
      ].join('_')
      const known = await flattened(
        makeInsv(dir, NAME, {
          layout: 'tracks',
          ...seen,
          written: { model: 'Insta360 X4', parameters }
        })
      )
      const likenessKnown = likenessToSphere(known)
      const unknown = await flattened(makeInsv(dir, NAME, { layout: 'tracks', ...seen }))

      expect(likenessKnown).toBeGreaterThan(28)
      expect(likenessKnown).toBeGreaterThan(likenessToSphere(unknown) + 5)
    },
    JOINING_MS
  )

  it('is refused when only one of its two files is there, and says which one is missing', async () => {
    const [first = ''] = makeInsv(dir, NAME, { layout: 'files' })

    await expect(flattened([first])).rejects.toThrow(
      `${NAME} holds only one of the two lenses: drop it together with VID_20260801_103000_10_001.insv.`
    )
  })

  it('is refused when it is not a 360 film', async () => {
    const flat = path.join(dir, 'wide.insv')
    execFileSync('ffmpeg', [
      ...['-v', 'error', '-f', 'lavfi', '-i', 'testsrc=s=320x180:d=0.2:r=10', '-f', 'mp4', flat]
    ])

    await expect(flattened([flat])).rejects.toThrow(
      `${NAME} is not an Insta360 360 film SkyDock can read.`
    )
  })
})

describe('what an Insta360 camera wrote about its lenses', () => {
  it('is left aside when it does not describe two lenses in the middle of their pictures', () => {
    expect(lensesIn('')).toBeNull()
    expect(lensesIn('1_1300_1440_1440_0_0_90_2880_2880_1')).toBeNull()
    expect(
      lensesIn('2_1300_200_1440_0_0_90_1300_4320_1440_0_0_90_5760_2880_1', 'Insta360 X3')
    ).toBeNull()
  })

  it('is read in the size of the film whatever size it was measured in', () => {
    const [first, second] = lensesIn('2_2600_2880_2880_0_0_90_2600_8640_2880_0_0_90_11520_5760_1')!
    expect(first).toEqual(second)
    expect(first).toMatchObject({ x: 0.5, y: 0.5 })
    expect(first.fov).toBeCloseTo(210.5, 1)
  })
})

describe('the name of an Insta360 film', () => {
  it('says when it was shot and which film is of the other lens', () => {
    expect(clockIn(NAME)).toBe('2026-08-01T10:30:00')
    expect(otherLensOf(NAME)).toBe('VID_20260801_103000_10_001.insv')
    expect(otherLensOf('VID_20260801_103000_10_001.insv')).toBe(NAME)
    expect(isSecondLens(NAME)).toBe(false)
    expect(isSecondLens('VID_20260801_103000_10_001.insv')).toBe(true)
    expect(otherLensOf('GS000001.360')).toBeNull()
  })

  it('tells the film from its small copy, which is not added', () => {
    expect(isDroppable(NAME)).toBe(true)
    expect(isDroppable('GS000001.360')).toBe(true)
    expect(isDroppable('LRV_20260801_103000_11_001.insv')).toBe(false)
  })
})
