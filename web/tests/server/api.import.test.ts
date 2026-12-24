import { execFileSync } from 'node:child_process'
import * as fs from 'node:fs'
import * as path from 'node:path'
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { loadManifestAsync, saveManifest, subscribe } from '@skydock/scripts'
import type { LiveEvent } from '@skydock/scripts'
import { computeFileId } from '../../../packages/skydock-scripts/src/fileId'
import { action } from '../../app/routes/api.import'
import { createTmpDir } from './fixtures'
import { makeInsv } from '../../../packages/skydock-scripts/tests/insvFixtures'

const processing = vi.hoisted(() => vi.fn(() => Promise.resolve({ copied: 0, processedGroups: 0 })))

vi.mock('../../../packages/skydock-scripts/src/process', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../packages/skydock-scripts/src/process')>()),
  processJumps: processing
}))

type Answer = { ok: boolean; outcome?: string; filename?: string; error?: string }

const SHOT = new Date(2026, 7, 1, 10, 0, 0)

const JOINING_MS = 60_000

const dropped = async (params: Record<string, string>, bytes: BodyInit = 'a clip') => {
  const url = `http://localhost/api/import?${new URLSearchParams(params).toString()}`
  const response = await action({
    request: new Request(url, { method: 'POST', body: bytes, duplex: 'half' } as RequestInit),
    params: {},
    context: {} as never
  } as never)
  return (await response.json()) as Answer
}

const useWorkFolder = (prefix: string) => {
  const folder = { path: '' }
  let was: string | undefined
  let wasConfig: string | undefined

  beforeEach(async () => {
    folder.path = createTmpDir(prefix)
    was = process.env.SKYDOCK_OUTPUT_DIR
    wasConfig = process.env.SKYDOCK_CONFIG_DIR
    process.env.SKYDOCK_OUTPUT_DIR = folder.path
    process.env.SKYDOCK_CONFIG_DIR = folder.path
    await saveManifest(path.join(folder.path, 'manifest.json'), {
      version: 1,
      createdAt: '2026-08-01',
      files: [],
      groups: [],
      destinations: [{ name: 'Yverdon' }]
    })
  })

  afterEach(() => {
    fs.rmSync(folder.path, { recursive: true, force: true })
    if (was === undefined) delete process.env.SKYDOCK_OUTPUT_DIR
    else process.env.SKYDOCK_OUTPUT_DIR = was
    if (wasConfig === undefined) delete process.env.SKYDOCK_CONFIG_DIR
    else process.env.SKYDOCK_CONFIG_DIR = wasConfig
  })

  return folder
}

describe('a file added from the computer', () => {
  const work = useWorkFolder('skydock-api-import-test-')

  it('is copied into the originals, under the day it was taken', async () => {
    const said = await dropped({
      target: 'sort',
      filename: 'from-phone.mp4',
      lastModified: String(SHOT.getTime())
    })

    expect(said.ok).toBe(true)
    const landed = path.join(work.path, 'original_files', '2026-08-01', 'from-phone.mp4')
    expect(fs.existsSync(landed)).toBe(true)
    expect(fs.readFileSync(landed, 'utf-8')).toBe('a clip')
  })

  it('is turned into one flat film when it is a GoPro Max .360, and kept under its own name as an mp4', async () => {
    const from = path.join(work.path, 'GS000001.360')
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
      '-map',
      '0',
      '-map',
      '1',
      '-c:v',
      'libx264',
      '-f',
      'mp4',
      from
    ])
    fs.utimesSync(from, SHOT, SHOT)

    const said = await dropped({ target: 'sort', path: from })

    expect(said).toMatchObject({ ok: true, filename: 'GS000001.mp4' })
    const landed = path.join(work.path, 'original_files', '2026-08-01', 'GS000001.mp4')
    const size = execFileSync('ffprobe', [
      '-v',
      'error',
      '-show_entries',
      'stream=width,height',
      '-of',
      'csv=p=0',
      landed
    ])
      .toString()
      .trim()
    expect(size).toBe('4096,2048')
  })

  it('is refused with the reason when a .360 is not a GoPro Max film', async () => {
    const said = await dropped({ target: 'sort', filename: 'GS000002.360' })

    expect(said).toMatchObject({
      ok: false,
      error: 'GS000002.360 is not a GoPro Max film SkyDock can read.'
    })
  })

  describe('when it is an Insta360 film', () => {
    const NAME = 'VID_20260801_103000_00_001.insv'

    const elsewhere = () => {
      const folder = path.join(work.path, 'elsewhere')
      fs.mkdirSync(folder)
      return folder
    }

    const landedFlat = async () => {
      const landed = path.join(
        work.path,
        'original_files',
        '2026-08-01',
        'VID_20260801_103000_00_001.mp4'
      )
      const size = execFileSync('ffprobe', [
        ...['-v', 'error', '-select_streams', 'v', '-show_entries', 'stream=width,height'],
        ...['-of', 'csv=p=0', landed]
      ])
      const manifest = await loadManifestAsync(path.join(work.path, 'manifest.json'))
      return { size: size.toString().trim(), files: manifest?.files ?? [] }
    }

    const SHOT_HERE = new Date(2026, 7, 1, 10, 30, 0).getTime() / 1000

    it(
      'is turned into one flat film, dated on the clock its name keeps',
      async () => {
        const [film = ''] = makeInsv(elsewhere(), NAME, { layout: 'tracks' })

        const said = await dropped({ target: 'sort', path: film })

        expect(said).toMatchObject({ ok: true, filename: 'VID_20260801_103000_00_001.mp4' })
        const { size, files } = await landedFlat()
        expect(size).toBe('4096,2048')
        expect(files).toHaveLength(1)
        expect(files[0]?.mtime).toBe(SHOT_HERE)
      },
      JOINING_MS
    )

    it(
      'is one film when the camera wrote one file for each lens, read off this machine',
      async () => {
        const [film = '', secondLens = ''] = makeInsv(elsewhere(), NAME, { layout: 'files' })

        const said = await dropped({ target: 'sort', path: film, secondLens })

        expect(said).toMatchObject({ ok: true, outcome: 'added' })
        const { size, files } = await landedFlat()
        expect(size).toBe('4096,2048')
        expect(files).toHaveLength(1)
        expect(fs.existsSync(film) && fs.existsSync(secondLens)).toBe(true)
        expect(fs.existsSync(path.join(work.path, '.incoming'))).toBe(false)
      },
      JOINING_MS
    )

    it(
      'is one film when the two files are sent one after the other',
      async () => {
        const [film = '', other = ''] = makeInsv(elsewhere(), NAME, { layout: 'files' })
        const first = fs.readFileSync(film)

        const said = await dropped(
          { target: 'sort', filename: NAME, secondLensAt: String(first.length) },
          Buffer.concat([first, fs.readFileSync(other)])
        )

        expect(said).toMatchObject({ ok: true, outcome: 'added' })
        expect((await landedFlat()).size).toBe('4096,2048')
      },
      JOINING_MS
    )

    it(
      'is refused when the file of the other lens did not come with it',
      async () => {
        const [film = ''] = makeInsv(elsewhere(), NAME, { layout: 'files' })

        expect(await dropped({ target: 'sort', path: film })).toMatchObject({
          ok: false,
          error: `${NAME} holds only one of the two lenses: drop it together with VID_20260801_103000_10_001.insv.`
        })
        expect(fs.existsSync(path.join(work.path, '.incoming'))).toBe(false)
      },
      JOINING_MS
    )

    it('is refused when it is the small copy the camera keeps beside it', async () => {
      const name = 'LRV_20260801_103000_11_001.insv'
      expect(await dropped({ target: 'sort', filename: name })).toMatchObject({
        ok: false,
        error: `${name} is not a video or a photo SkyDock knows.`
      })
    })
  })

  it('is read off this machine when the drop gave only where it is', async () => {
    const elsewhere = path.join(work.path, 'elsewhere')
    fs.mkdirSync(elsewhere)
    const from = path.join(elsewhere, 'from phone.mp4')
    fs.writeFileSync(from, 'a clip')
    fs.utimesSync(from, SHOT, SHOT)

    const said = await dropped({ target: 'sort', path: from })

    expect(said).toMatchObject({ ok: true, filename: 'from phone.mp4' })
    const landed = path.join(work.path, 'original_files', '2026-08-01', 'from phone.mp4')
    expect(fs.readFileSync(landed, 'utf-8')).toBe('a clip')
    expect(fs.existsSync(from)).toBe(true)
  })

  it('says so when the address is one this machine cannot read', async () => {
    const said = await dropped({ target: 'sort', path: path.join(work.path, 'no', 'such.mp4') })

    expect(said).toMatchObject({
      ok: false,
      error: 'such.mp4 is not a file this machine can read.'
    })
  })

  it('is refused when the address names nowhere', async () => {
    const said = await dropped({ target: 'somewhere', filename: 'from-phone.mp4' })

    expect(said).toMatchObject({ ok: false, error: 'Nothing to add.' })
    expect(fs.existsSync(path.join(work.path, 'original_files'))).toBe(false)
  })

  it('is refused when it arrives without a name', async () => {
    const said = await dropped({ target: 'sort' })

    expect(said).toMatchObject({ ok: false, error: 'Nothing to add.' })
  })
})

describe('a file being copied in from the computer', () => {
  const work = useWorkFolder('skydock-api-import-live-')
  let heard: LiveEvent[]
  let stop: (() => void) | null = null

  beforeEach(() => {
    heard = []
    stop = subscribe((event) => heard.push(event))
  })

  afterEach(async () => {
    await drop('end')
    stop?.()
    stop = null
  })

  const drop = async (what: 'begin' | 'end', body?: object) => {
    const url = `http://localhost/api/import?${what}=1&batch=b`
    await action({
      request: new Request(url, {
        method: 'POST',
        ...(body ? { body: JSON.stringify(body) } : {})
      }),
      params: {},
      context: {} as never
    } as never)
  }
  const begin = (size: number) =>
    drop('begin', {
      batch: 'b',
      where: 'Yverdon',
      files: [{ key: 'drop-0', name: 'long.mp4', size }]
    })

  const rowEvents = () =>
    heard.flatMap((event) =>
      event.kind === 'job' && event.type === 'import' && event.row ? [event.row] : []
    )

  it('says how far through it is, by the name the page gave that copy', async () => {
    const clip = 'x'.repeat(4096)
    await begin(clip.length)

    const said = await dropped(
      {
        target: 'sort',
        filename: 'long.mp4',
        lastModified: String(SHOT.getTime()),
        batch: 'b',
        key: 'drop-0',
        size: String(clip.length)
      },
      clip
    )

    expect(said.ok).toBe(true)
    const steps = rowEvents()
    expect(steps.length).toBeGreaterThan(0)
    expect(steps.every((step) => step.key === 'drop-0')).toBe(true)
    expect(steps.some((step) => step.part === 1)).toBe(true)
    expect(steps.at(-1)).toMatchObject({ at: 'done' })
  })

  it('says nothing at all when nobody asked to be told', async () => {
    await dropped(
      { target: 'sort', filename: 'quiet.mp4', lastModified: String(SHOT.getTime()) },
      'a clip'
    )

    expect(rowEvents()).toEqual([])
  })

  it('is known by its bytes, not by its name', async () => {
    const clip = 'x'.repeat(100_000)

    await dropped(
      {
        target: 'sort',
        filename: 'long.mp4',
        lastModified: String(SHOT.getTime()),
        batch: 'b',
        key: 'drop-0',
        size: String(clip.length)
      },
      clip
    )

    const landed = path.join(work.path, 'original_files', '2026-08-01', 'long.mp4')
    const saved = await loadManifestAsync(path.join(work.path, 'manifest.json'))
    expect(saved?.files[0]?.id).toBe(await computeFileId(landed))
  })

  it('says the copy is over before it says it is done', async () => {
    const clip = 'x'.repeat(4096)
    await begin(clip.length)

    await dropped(
      {
        target: 'sort',
        filename: 'long.mp4',
        lastModified: String(SHOT.getTime()),
        batch: 'b',
        key: 'drop-0',
        size: String(clip.length)
      },
      clip
    )

    const phases = rowEvents().map((row) => row.phase)
    expect(phases).toContain('reading')
    expect(phases.indexOf('reading')).toBeLessThan(
      rowEvents().findIndex((row) => row.at === 'done')
    )
    const fromReading = rowEvents().slice(phases.indexOf('reading'))
    expect(fromReading.every((row) => row.part === undefined || row.part === 1)).toBe(true)

    await drop('end')
    expect(heard.some((e) => e.kind === 'job' && e.type === 'import' && e.stage === 'done')).toBe(
      true
    )
  })
})

describe('a file added from the computer to a montage that is prepared', () => {
  const work = useWorkFolder('skydock-api-import-montage-')

  it('joins it, and keeps the montage as prepared', async () => {
    const manifestPath = path.join(work.path, 'manifest.json')
    await saveManifest(manifestPath, {
      version: 1,
      createdAt: '2026-08-01',
      files: [],
      groups: [
        {
          id: 'g1',
          label: 'jump',
          day: '01.08.2026',
          montageJump: true,
          passenger: { firstname: 'Luc', lastname: 'Favre' },
          processed: true,
          files: []
        }
      ],
      destinations: []
    })
    processing.mockClear()

    const said = await dropped({
      target: 'montage:g1',
      filename: 'late.mp4',
      lastModified: String(SHOT.getTime())
    })

    expect(said.ok).toBe(true)
    const after = (await loadManifestAsync(manifestPath))!
    expect(after.groups[0]?.processed).toBe(true)
    expect(after.groups[0]?.files.map((f) => f.filename)).toEqual(['late.mp4'])
    expect(processing).not.toHaveBeenCalled()
  })
})
