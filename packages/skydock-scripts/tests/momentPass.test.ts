// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import * as fs from 'node:fs'
import * as path from 'node:path'
import { buildMissingMoments, ensureMoments, needsMoments } from '../src/momentPass'
import { subscribe } from '../src/live'
import type { LiveEvent } from '../src/live'
import { loadManifestAsync, saveManifest } from '../src/manifest'
import type { Manifest, ManifestFile } from '../src/types'
import { stopTools } from '../src/tools'
import { createTmpDir, execSyncMock, tellTools, writeTempFile } from './fixtures'

vi.mock('node:child_process', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:child_process')>()
  const { execFileSyncMock, execFileViaSyncMock } = await import('./fixtures')
  return { ...actual, execFileSync: execFileSyncMock, execFile: execFileViaSyncMock }
})

const manifestOf = (files: ManifestFile[]): Manifest => ({
  version: 1,
  createdAt: new Date().toISOString(),
  files,
  groups: []
})

const clip = (filePath: string, id: string): ManifestFile => ({
  path: filePath,
  size: 1024,
  mtime: 1_754_000_000,
  filename: path.basename(filePath),
  id
})

describe('finding where the jump is in each clip', () => {
  let outputDir: string

  beforeEach(() => {
    tellTools()
    outputDir = createTmpDir('skydock-moments-')
  })

  afterEach(() => {
    fs.rmSync(outputDir, { recursive: true, force: true })
    globalThis.skydockClosing = undefined
    execSyncMock.mockReset()
    vi.unstubAllEnvs()
  })

  it('is asked of clips not yet asked, and of nothing else', async () => {
    const src = writeTempFile(outputDir, 'original_files/GX010023.MP4')
    const photo = writeTempFile(outputDir, 'original_files/GOPR1100.JPG')

    expect(await needsMoments(clip(src, 'v1'))).toBe(true)
    expect(await needsMoments(clip(photo, 'p1'))).toBe(false)
    expect(await needsMoments({ ...clip(src, 'v1'), moments: null })).toBe(false)
    expect(await needsMoments({ ...clip(src, 'v1'), freed: true })).toBe(false)
  })

  it('writes down that a clip has no jump in it, so it is not asked twice', async () => {
    const src = writeTempFile(outputDir, 'original_files/GX010023.MP4')
    const manifest = manifestOf([clip(src, 'abc123')])

    expect(await ensureMoments(manifest)).toBe(1)
    expect(manifest.files[0]?.moments).toBeNull()
    expect(await ensureMoments(manifest)).toBe(0)
  })

  it('says as it happens that the jump in a clip is being found, and what was found', async () => {
    const src = writeTempFile(outputDir, 'original_files/GX010023.MP4')
    const manifest = manifestOf([clip(src, 'abc123')])
    const heard: LiveEvent[] = []
    const stop = subscribe((event) => event.kind !== 'job' && heard.push(event))

    await ensureMoments(manifest)
    stop()

    expect(heard[0]).toEqual({ kind: 'file', work: 'moments', fileId: 'abc123', percent: 0 })
    expect(heard.at(-1)).toEqual({
      kind: 'file-done',
      work: 'moments',
      fileId: 'abc123',
      ok: true,
      moments: null
    })
  })

  it('says nothing of a clip that was already asked', async () => {
    const src = writeTempFile(outputDir, 'original_files/GX010023.MP4')
    const manifest = manifestOf([{ ...clip(src, 'abc123'), moments: null }])
    const heard: LiveEvent[] = []
    const stop = subscribe((event) => event.kind !== 'job' && heard.push(event))

    await ensureMoments(manifest)
    stop()

    expect(heard).toEqual([])
  })

  it('has the answer on the disk before the board is told', async () => {
    const src = writeTempFile(outputDir, 'original_files/GX010023.MP4')
    const manifestPath = path.join(outputDir, 'manifest.json')
    await saveManifest(manifestPath, manifestOf([clip(src, 'abc123')]))
    const onDisk: (boolean | null)[] = []
    const reads: Promise<void>[] = []
    const stop = subscribe((event) => {
      if (event.kind === 'file-done')
        reads.push(
          loadManifestAsync(manifestPath).then((board) => {
            onDisk.push(board?.files[0]?.moments === null)
          })
        )
    })

    await buildMissingMoments(outputDir)
    await Promise.all(reads)
    stop()

    expect(onDisk).toEqual([true])
  })

  it('says nothing of a clip while what reads it is not there', async () => {
    tellTools(['ffprobe'])
    const src = writeTempFile(outputDir, 'original_files/GX010023.MP4')
    const manifest = manifestOf([clip(src, 'abc123')])

    expect(await ensureMoments(manifest)).toBe(0)
    expect(manifest.files[0]?.moments).toBeUndefined()
  })

  it('does not say that a clip has no jump in it when SkyDock is closed while it is read', async () => {
    execSyncMock.mockImplementation(() => {
      stopTools()
      throw new Error('killed')
    })
    const manifest = manifestOf(
      ['GX010023.MP4', 'GX010024.MP4'].map((name) =>
        clip(writeTempFile(outputDir, `original_files/${name}`), name)
      )
    )

    expect(await ensureMoments(manifest)).toBe(0)
    expect(manifest.files.map(({ moments }) => moments)).toEqual([undefined, undefined])
  })

  it('does not undo what was changed while it read', async () => {
    const src = writeTempFile(outputDir, 'original_files/GX010023.MP4')
    const manifestPath = path.join(outputDir, 'manifest.json')
    await saveManifest(manifestPath, manifestOf([clip(src, 'abc123')]))

    const pass = buildMissingMoments(outputDir)
    await saveManifest(
      manifestPath,
      manifestOf([{ ...clip(src, 'abc123'), cropStart: 4, cropEnd: 9 }])
    )
    await pass

    const saved = (await loadManifestAsync(manifestPath))!
    expect(saved.files[0]?.cropStart).toBe(4)
    expect(saved.files[0]?.moments).toBeNull()
  })
})
