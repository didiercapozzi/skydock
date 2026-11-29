// @vitest-environment node
import * as fs from 'node:fs'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { loadManifestAsync, saveManifest } from '../src/manifest'
import { getManifestPath } from '../src/utils'
import { createTmpDir } from './fixtures'

let outputDir: string

beforeEach(() => {
  outputDir = createTmpDir('skydock-reframe-manifest-')
})

afterEach(() => fs.rmSync(outputDir, { recursive: true, force: true }))

const keys = [
  { at: 0, yaw: -20, pitch: 5, roll: 0, fov: 90 },
  { at: 12.5, yaw: 80, pitch: -10, roll: 15, fov: 60 }
]

describe('the camera snapshots of a 360 file', () => {
  it('are kept with the file, loose or in a jump, as its trim is', async () => {
    const file = {
      path: '/o/GS1.mp4',
      size: 10,
      mtime: 1,
      filename: 'GS1.mp4',
      id: 'aaaa1111',
      reframe: { keys }
    }
    await saveManifest(getManifestPath(outputDir), {
      version: 2,
      createdAt: 'x',
      files: [file, { ...file, path: '/o/GS2.mp4', filename: 'GS2.mp4', id: 'bbbb2222' }],
      groups: [
        {
          id: 'g1',
          label: 'g1',
          day: '01.08.2026',
          files: [{ ...file, id: 'bbbb2222', path: '/o/GS2.mp4', filename: 'GS2.mp4' }]
        }
      ]
    } as never)

    const back = (await loadManifestAsync(getManifestPath(outputDir)))!

    expect(back.files.find((f) => f.id === 'aaaa1111')?.reframe).toEqual({ keys })
    expect(back.groups[0]!.files[0]!.reframe).toEqual({ keys })
  })

  it('keep with them the part that was followed', async () => {
    const follow = {
      start: 1,
      end: 3,
      keys: [
        { at: 1, yaw: 10, pitch: 0 },
        { at: 3, yaw: 40, pitch: 5 }
      ]
    }
    const file = {
      path: '/o/GS1.mp4',
      size: 10,
      mtime: 1,
      filename: 'GS1.mp4',
      id: 'aaaa1111',
      reframe: { keys },
      follow
    }
    await saveManifest(getManifestPath(outputDir), {
      version: 2,
      createdAt: 'x',
      files: [file],
      groups: [{ id: 'g1', label: 'g1', day: '01.08.2026', files: [file] }]
    } as never)

    const back = (await loadManifestAsync(getManifestPath(outputDir)))!

    expect(back.files[0]!.follow).toEqual(follow)
    expect(back.groups[0]!.files[0]!.follow).toEqual(follow)
  })

  it('are taken off the file when none is left', async () => {
    const file = { path: '/o/GS1.mp4', size: 10, mtime: 1, filename: 'GS1.mp4', id: 'aaaa1111' }
    await saveManifest(getManifestPath(outputDir), {
      version: 2,
      createdAt: 'x',
      files: [file],
      groups: [{ id: 'g1', label: 'g1', day: '01.08.2026', files: [{ ...file, reframe: null }] }]
    } as never)

    const back = (await loadManifestAsync(getManifestPath(outputDir)))!

    expect(back.groups[0]!.files[0]!.reframe ?? null).toBeNull()
  })
})
