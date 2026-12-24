// @vitest-environment node
import * as fs from 'node:fs'
import * as path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { restored } from '../src/bringBack'
import { copiesOwed } from '../src/fileStatus'
import { loadManifestAsync, saveManifest } from '../src/manifest'
import { sameEditedGroup } from '../src/montageArtifacts'
import { moveFiles } from '../src/moveFiles'
import { resetFresh } from '../src/resetFresh'
import { resetMontage } from '../src/resetMontage'
import type { Manifest, ManifestFile, ManifestGroup } from '../src/types'
import { createTmpDir, manifestFile } from './fixtures'

const reframe = { keys: [{ at: 0, yaw: 20, pitch: 0, roll: 0, fov: 90 }] }
const follow = { start: 0, end: 1, keys: [{ at: 0, yaw: 20, pitch: 0 }] }

let dir: string

beforeEach(() => {
  dir = createTmpDir('skydock-file-edits-')
})

afterEach(() => fs.rmSync(dir, { recursive: true, force: true }))

const clip = (id: string, over: Partial<ManifestFile> = {}) => {
  const file = manifestFile(id, 1_788_000_000, over)
  const where = path.join(dir, 'original_files', `${id}.mp4`)
  fs.mkdirSync(path.dirname(where), { recursive: true })
  fs.writeFileSync(where, id)
  return { ...file, path: where }
}

const jump = (files: ManifestFile[], over: Partial<ManifestGroup> = {}): ManifestGroup => ({
  id: 'g1',
  label: 'jump',
  day: '29.08.2026',
  files,
  ...over
})

const board = (files: ManifestFile[], groups: ManifestGroup[] = []): Manifest => ({
  version: 1,
  createdAt: 'x',
  files,
  groups,
  destinations: [{ name: 'Yverdon' }]
})

describe('a file whose 360 camera was aimed after it was prepared', () => {
  it('is owed its copy, so nothing of it is freed or sent as it was', () => {
    const file = clip('a')
    const made = {
      ...file,
      reframe,
      processed: {
        path: path.join(dir, 'a_flat.mp4'),
        size: 1,
        at: 1,
        source: { id: 'a', size: file.size, mtime: file.mtime }
      }
    }

    expect(copiesOwed([made])).toEqual([made])
    expect(copiesOwed([{ ...file, reframe }])).toHaveLength(1)
    expect(copiesOwed([file])).toEqual([])
  })

  it('is a change to its montage, as a trim is', () => {
    const file = clip('a')

    expect(sameEditedGroup(jump([file]), jump([{ ...file, reframe }]))).toBe(false)
    expect(sameEditedGroup(jump([file]), jump([{ ...file, follow }]))).toBe(false)
    expect(sameEditedGroup(jump([file]), jump([{ ...file, rotation: 0, cropStart: null }]))).toBe(
      true
    )
  })
})

describe('what was taken off a clip in its jump', () => {
  it('does not come back when the clip is sent back to Fresh files', async () => {
    const loose = clip('a', { cropStart: 2, rotation: 90, reframe, follow })
    const record = path.join(dir, 'manifest.json')
    await saveManifest(record, board([loose, clip('b')], [jump([loose, clip('b')])]))
    const olderRecord = { ...JSON.parse(fs.readFileSync(record, 'utf-8')), version: 2 }
    fs.writeFileSync(record, JSON.stringify(olderRecord))
    const manifest = (await loadManifestAsync(record))!

    await moveFiles(manifest, new Set(['a']), { destination: null })

    const back = JSON.parse(JSON.stringify(manifest.files.find((f) => f.id === 'a')))
    expect(back).not.toHaveProperty('cropStart')
    expect(back).not.toHaveProperty('rotation')
    expect(back).not.toHaveProperty('reframe')
    expect(back).not.toHaveProperty('follow')
  })
})

describe('putting files back as they were shot', () => {
  it('takes the 360 camera off a file reset in Fresh files', async () => {
    const manifest = board([clip('a', { reframe, follow })])

    await resetFresh(manifest)

    expect(JSON.parse(JSON.stringify(manifest.files[0]))).not.toHaveProperty('reframe')
    expect(JSON.parse(JSON.stringify(manifest.files[0]))).not.toHaveProperty('follow')
  })

  it('takes it off a flat copy brought back, which is not to be reframed again', () => {
    const file = clip('a', { reframe, follow })

    const after = restored(board([file], [jump([file])]), 'a', { id: 'copy', size: 3 })

    for (const one of [after.files[0]!, after.groups[0]!.files[0]!]) {
      expect(one.reframe).toBeUndefined()
      expect(one.follow).toBeUndefined()
    }
  })

  it('takes it off the files of a montage that is deleted, and leaves it on one that is only reset', async () => {
    const aimed = () => {
      const file = clip('a', { reframe, follow })
      return board(
        [file],
        [jump([file], { montageJump: true, passenger: { firstname: 'Luc', lastname: 'Favre' } })]
      )
    }
    const kept = aimed()
    await resetMontage(kept, dir, 'g1')
    expect(kept.files[0]!.reframe).toEqual(reframe)

    const { deleteMontage } = await import('../src/resetMontage')
    const gone = aimed()
    await deleteMontage(gone, dir, 'g1')

    expect(gone.files[0]!.reframe).toBeUndefined()
    expect(gone.files[0]!.follow).toBeUndefined()
  })
})
