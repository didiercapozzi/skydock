// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import * as fs from 'node:fs'
import * as path from 'node:path'
import { changeBoard, loadManifestAsync, saveManifest } from '../src/manifest'
import { createTmpDir } from './fixtures'

let outputDir: string

beforeEach(() => {
  outputDir = createTmpDir('skydock-paths-')
})

afterEach(() => {
  fs.rmSync(outputDir, { recursive: true, force: true })
})

describe('a work folder reached by another name', () => {
  it('reads a clip written with the other name as the one that is here', async () => {
    const here = path.join(outputDir, 'original_files', '2026-10-03', 'DJI_0001.MP4')
    fs.mkdirSync(path.dirname(here), { recursive: true })
    fs.writeFileSync(here, 'x')
    const written = '/home/capo/Documents/skydock/output/original_files/2026-10-03/DJI_0001.MP4'
    const gone = '/home/capo/Documents/skydock/output/processed/Yverdon/a.mp4'
    const manifestPath = path.join(outputDir, 'manifest.json')
    await saveManifest(manifestPath, {
      version: 1,
      files: [
        {
          path: written,
          size: 1,
          mtime: 1,
          filename: 'DJI_0001.MP4',
          id: 'a',
          processed: { path: gone, size: 1, at: 1, source: { size: 1, mtime: 1 } }
        }
      ],
      groups: []
    })

    const read = (await loadManifestAsync(manifestPath))!.files[0]!

    expect(read.path).toBe(here)
    expect(read.processed?.path).toBe(gone)
  })

  it('leaves a path alone that is nowhere here', async () => {
    const manifestPath = path.join(outputDir, 'manifest.json')
    const written = '/elsewhere/output/original_files/2026-10-03/DJI_0002.MP4'
    await saveManifest(manifestPath, {
      version: 1,
      files: [{ path: written, size: 1, mtime: 1, filename: 'DJI_0002.MP4', id: 'b' }],
      groups: []
    })

    expect((await loadManifestAsync(manifestPath))!.files[0]!.path).toBe(written)
  })
})

describe('a record of an earlier version', () => {
  it('tells a clip that was its own small copy from one that had one made', async () => {
    const manifestPath = path.join(outputDir, 'manifest.json')
    const clip = (id: string) => ({ path: `/o/${id}.MP4`, size: 1, mtime: 1, id })
    const files = [
      { ...clip('small'), proxy: '/o/small.MP4' },
      { ...clip('big'), proxy: '/o/proxies/big.mp4' },
      clip('waiting')
    ]
    fs.writeFileSync(manifestPath, JSON.stringify({ version: 2, files }))

    const read = (await loadManifestAsync(manifestPath))!

    expect(read.files.map((file) => [file.id, file.small ?? false])).toEqual([
      ['small', true],
      ['big', false],
      ['waiting', false]
    ])
  })

  it('stays beside the one that takes its place, as it was', async () => {
    const inFolder = (name: string) => path.join(outputDir, name)
    const clip = { path: '/o/a.MP4', size: 1, mtime: 1, id: 'a', filename: 'a.MP4' }
    const files = JSON.stringify({ version: 2, createdAt: '2026-10-03T10:00:00Z', files: [clip] })
    const jump = { id: 'j', label: 'First', day: '2026-10-03', files: [{ id: 'a', cropStart: 3 }] }
    const jumps = JSON.stringify({ groups: [jump] })
    fs.writeFileSync(inFolder('manifest.json'), files)
    fs.writeFileSync(inFolder('groups.json'), jumps)

    for (const name of ['Luc', 'Ana'])
      await changeBoard(inFolder('manifest.json'), (board) => {
        board.groups[0]!.name = name
      })

    expect(fs.readFileSync(inFolder('manifest.v2.json'), 'utf-8')).toBe(files)
    expect(fs.readFileSync(inFolder('groups.v2.json'), 'utf-8')).toBe(jumps)
    expect((await loadManifestAsync(inFolder('manifest.json')))!.groups).toMatchObject([
      { label: 'First', name: 'Ana', files: [{ id: 'a', cropStart: 3 }] }
    ])
  })

  it('leaves nothing beside a record that is of today', async () => {
    const manifestPath = path.join(outputDir, 'manifest.json')
    await saveManifest(manifestPath, { version: 3, files: [], groups: [] })

    await changeBoard(manifestPath, (board) => {
      board.destinations = [{ name: 'Yverdon' }]
    })

    expect(fs.readdirSync(outputDir).sort()).toEqual(['groups.json', 'manifest.json'])
  })
})
