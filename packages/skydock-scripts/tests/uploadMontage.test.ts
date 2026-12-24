// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import * as fs from 'node:fs'
import * as http from 'node:http'
import * as path from 'node:path'
import { uploadMontage } from '../src/uploadMontage'
import { uploadFiles } from '../src/uploadItems'
import { slugOf, stemOf } from '../src/sending'
import { stemFor } from '../src/sendNames'
import type { SendPlan } from '../src/types'
import { statMontageArtifacts, montageArtifacts } from '../src/montageArtifacts'
import type { Manifest, ManifestFile, ManifestGroup } from '../src/types'
import { saveNasSession } from '../src/nas'
import {
  cancelUploading,
  runUpload,
  UploadCancelled,
  uploadingNow,
  whenUploaded
} from '../src/uploading'
import type { NasSession } from '../src/nas'
import { createTmpDir, jsonResponse, loginSuccess, seen, stubFetch } from './fixtures'

const configDir = process.env.SKYDOCK_CONFIG_DIR

beforeEach(() => {
  seen.length = 0
})

afterEach(() => {
  vi.unstubAllGlobals()
  process.env.SKYDOCK_CONFIG_DIR = configDir
})

const startUploadServer = (onSending?: () => void) => {
  const uploads: { dest: string; name: string }[] = []
  const server = http.createServer((req, res) => {
    onSending?.()
    const chunks: Buffer[] = []
    req.on('data', (c: string | Buffer) => chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c)))
    req.on('end', () => {
      const body = Buffer.concat(chunks).toString('latin1')
      const dest = /name="path"\r\n\r\n([^\r]*)/.exec(body)?.[1] ?? ''
      const name = /filename="([^"]*)"/.exec(body)?.[1] ?? ''
      uploads.push({ dest, name })
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ success: true }))
    })
  })
  return new Promise<{ url: string; uploads: typeof uploads; close: () => Promise<void> }>(
    (resolve) => {
      server.listen(0, '127.0.0.1', () => {
        const address = server.address()
        const port = typeof address === 'object' && address ? address.port : 0
        resolve({
          url: `http://127.0.0.1:${port}`,
          uploads,
          close: () => new Promise<void>((done) => server.close(() => done()))
        })
      })
    }
  )
}

const stubDsm = ({ garbledList = false }: { garbledList?: boolean } = {}) =>
  stubFetch(async (url) => {
    if (url.includes('SYNO.API.Auth') && url.includes('method=login')) return loginSuccess('sid')
    if (url.includes('SYNO.API.Auth')) return jsonResponse({ success: true })
    if (url.includes('SYNO.FileStation.List'))
      return jsonResponse({
        success: true,
        data: {
          files: garbledList
            ? [
                {
                  name: 'skydock-origins.json',
                  path: `${new URL(url).searchParams.get('folder_path')}/skydock-origins.json`,
                  isdir: false
                }
              ]
            : []
        }
      })
    if (garbledList && url.includes('SYNO.FileStation.Download')) return new Response('{not json')
    if (url.includes('SYNO.FileStation.Sharing'))
      return jsonResponse({ success: true, data: { links: [{ url: '/sharing/abc' }] } })
    throw new Error(`unexpected call ${url}`)
  })

type SceneOptions = {
  film?: string | null
  videos?: number
  photos?: number
  processed?: boolean
  noPassenger?: boolean
  /* the board turned the photos, so that what is sent of them is their copies */
  turned?: boolean
}

const scene = (options: SceneOptions = {}) => {
  const {
    film = 'luc_favre_20260802.mp4',
    videos = 2,
    photos = 2,
    processed = true,
    noPassenger = false,
    turned = true
  } = options
  const passenger = noPassenger ? undefined : { firstname: 'Luc', lastname: 'Favre' }
  const outputDir = createTmpDir('skydock-upload-montage-')
  const originals = path.join(outputDir, 'original_files')
  const groupDir = path.join(outputDir, 'processed', 'Montages', 'Luc Favre')
  fs.mkdirSync(path.join(groupDir, 'videos'), { recursive: true })
  fs.mkdirSync(path.join(groupDir, 'photos'), { recursive: true })
  fs.mkdirSync(originals, { recursive: true })

  const files: ManifestFile[] = []
  for (let i = 0; i < videos; i++) {
    const source = path.join(originals, `GX01857${i}.MP4`)
    fs.writeFileSync(source, Buffer.alloc(64, i))
    const output = path.join(groupDir, 'videos', `luc_favre_20260802_11300${i}.mp4`)
    fs.writeFileSync(output, Buffer.alloc(32, i))
    files.push({
      path: source,
      size: 64,
      mtime: 1000 + i,
      filename: `GX01857${i}.MP4`,
      id: `v${i}`,
      processed: {
        path: output,
        size: 32,
        at: 1,
        source: { id: `v${i}`, size: 64, mtime: 1000 + i }
      }
    })
  }
  for (let i = 0; i < photos; i++) {
    const source = path.join(originals, `G004200${i}.JPG`)
    fs.writeFileSync(source, Buffer.alloc(16, i))
    const output = path.join(groupDir, 'photos', `luc_favre_20260802_11300${i}.jpg`)
    fs.writeFileSync(output, Buffer.alloc(8, i))
    files.push({
      path: source,
      size: 16,
      mtime: 2000 + i,
      filename: `G004200${i}.JPG`,
      id: `p${i}`,
      ...(turned ? { rotation: 90 as const } : {}),
      processed: {
        path: output,
        size: 8,
        at: 1,
        source: { id: `p${i}`, size: 16, mtime: 2000 + i }
      }
    })
  }

  if (!processed) for (const file of files) delete file.processed

  fs.writeFileSync(path.join(groupDir, 'luc_favre_20260802.edit.json'), '{"version":1}')
  if (film) fs.writeFileSync(path.join(groupDir, film), Buffer.alloc(128, 7))

  const group: ManifestGroup = {
    id: 'g1',
    label: 'jump',
    day: '02.08.2026',
    montageJump: true,
    passenger,
    files
  }
  const manifest: Manifest = {
    version: 1,
    createdAt: '2026-08-02',
    files,
    groups: [group],
    destinations: [
      { name: 'Passengers', path: '/SkyDock/Passengers' },
      { name: 'Backup', path: '/Backup' },
      { name: 'Yverdon' }
    ]
  }
  return { outputDir, groupDir, group, manifest }
}

const session = (url: string): NasSession => ({ hostname: url, username: 'u', sessionId: 'sid' })

const PLAN: SendPlan = {
  zips: [{ ending: 'videos', parts: ['videos', 'project'] }],
  placed: { 'zip:videos': ['Backup'], film: ['Passengers'], photos: ['Passengers'] }
}

const upload = async (
  options: SceneOptions = {},
  plan: SendPlan = PLAN,
  storage: { garbledList?: boolean } = {}
) => {
  const built = scene(options)
  const server = await startUploadServer()
  stubDsm(storage)
  process.env.SKYDOCK_CONFIG_DIR = path.join(built.outputDir, 'config')
  await saveNasSession({ hostname: server.url, username: 'u', sessionId: 'sid' })
  try {
    const result = await uploadMontage({
      outputDir: built.outputDir,
      manifest: built.manifest,
      group: built.group,
      session: session(server.url),
      plan
    })
    const sent = server.uploads.filter((u) => u.name !== 'skydock-origins.json')
    return { ...built, result, uploads: sent, stem: stemOf(built.group) }
  } finally {
    await server.close()
  }
}

const into = (uploads: { dest: string; name: string }[], dest: string) =>
  uploads
    .filter((u) => u.dest === dest)
    .map((u) => u.name)
    .sort()

const contents = (groupDir: string, name: string) =>
  JSON.parse(fs.readFileSync(path.join(groupDir, '.send', `${name}.contents`), 'utf-8')) as string[]

describe('uploading a montage — when the storage’s list will not follow', () => {
  it('is done all the same, and says the list was not updated', async () => {
    const { result, uploads } = await upload({}, PLAN, { garbledList: true })

    expect(uploads.length).toBeGreaterThan(0)
    expect(result.originsProblem).toMatch(/list of what it holds was not updated/)
  })
})

describe('uploading a montage — where each item goes', () => {
  it('puts each item in the destinations it was put in, in the project folder named after the montage', async () => {
    const { uploads, stem } = await upload()
    expect(into(uploads, '/SkyDock/Passengers/luc-favre')).toEqual([`${stem}.mp4`])
    expect(into(uploads, '/SkyDock/Passengers/luc-favre/photos')).toEqual([
      'luc_favre_20260802_113000.jpg',
      'luc_favre_20260802_113001.jpg'
    ])
    expect(into(uploads, '/Backup/luc-favre')).toEqual([`${stem}.videos.zip`])
  })

  it('sends the photos as they came off the camera when the board changed none of them', async () => {
    const { uploads } = await upload({ turned: false })

    expect(into(uploads, '/SkyDock/Passengers/luc-favre/photos')).toEqual([
      'G0042000.JPG',
      'G0042001.JPG'
    ])
  })

  it('sends the same item to every destination it was put in, built once', async () => {
    const { uploads, stem } = await upload(
      {},
      {
        ...PLAN,
        placed: { ...PLAN.placed, film: ['Passengers', 'Backup'] }
      }
    )
    expect(into(uploads, '/SkyDock/Passengers/luc-favre')).toContain(`${stem}.mp4`)
    expect(into(uploads, '/Backup/luc-favre')).toContain(`${stem}.mp4`)
  })

  it('sends nothing that was put nowhere', async () => {
    const { uploads } = await upload(
      {},
      { ...PLAN, placed: { 'zip:videos': ['Backup'], film: ['Passengers'] } }
    )
    expect(uploads.some((u) => u.dest.endsWith('/photos'))).toBe(false)
  })

  it('asks for a link only where the film went', async () => {
    await upload()
    const shares = seen
      .map((call) => new URL(call.url, 'http://stub').searchParams)
      .filter((p) => p.get('api') === 'SYNO.FileStation.Sharing')
      .map((p) => p.get('path'))
      .filter((p) => p !== null)
    expect(shares.length).toBeGreaterThan(0)
    expect(shares.every((p) => p.includes('/SkyDock/Passengers/luc-favre'))).toBe(true)
  })

  it('never sends the working copies of the videos', async () => {
    const { uploads, stem } = await upload()
    expect(uploads.filter((u) => u.name.endsWith('.mp4')).map((u) => u.name)).toEqual([
      `${stem}.mp4`
    ])
  })

  it('records what went where: each part’s first place, and every place', async () => {
    const { result, stem } = await upload()
    expect(result.record.shareUrl).toContain('/sharing/abc')
    expect(result.record.film?.remotePath).toBe(`/SkyDock/Passengers/luc-favre/${stem}.mp4`)
    expect(result.record.rushes).toMatchObject({
      remotePath: `/Backup/luc-favre/${stem}.videos.zip`,
      holds: ['videos', 'project']
    })
    expect(result.record.photoFiles?.map((f) => f.remotePath).sort()).toEqual([
      '/SkyDock/Passengers/luc-favre/photos/luc_favre_20260802_113000.jpg',
      '/SkyDock/Passengers/luc-favre/photos/luc_favre_20260802_113001.jpg'
    ])
    expect(result.record.sent).toContainEqual({
      name: `${stem}.mp4`,
      holds: ['film'],
      to: ['/SkyDock/Passengers/luc-favre'],
      size: 128
    })
  })

  it('records how big each item was, and the name of every entry in each zip', async () => {
    const { result, stem } = await upload()

    expect(result.record.sent).toContainEqual({
      name: `${stem}.videos.zip`,
      holds: ['videos', 'project'],
      to: ['/Backup/luc-favre'],
      size: expect.any(Number),
      zip: true,
      contents: ['videos/GX018570.MP4', 'videos/GX018571.MP4', `${stem}.edit.json`]
    })
  })
})

describe('uploading a montage — where in a destination', () => {
  it('puts the items straight into a destination’s folder when asked', async () => {
    const { uploads, stem } = await upload({}, { ...PLAN, inRoot: ['Passengers'] })
    expect(into(uploads, '/SkyDock/Passengers')).toEqual([`${stem}.mp4`])
    expect(into(uploads, '/SkyDock/Passengers/photos')).toHaveLength(2)
    expect(into(uploads, '/Backup/luc-favre')).toEqual([`${stem}.videos.zip`])
  })

  it('names the project folder as asked', async () => {
    const { uploads, stem } = await upload({}, { ...PLAN, folder: 'boogie-2026' })
    expect(into(uploads, '/SkyDock/Passengers/boogie-2026')).toEqual([`${stem}.mp4`])
  })

  it('makes a folder name of lowercase letters, digits and dashes', () => {
    expect(slugOf('Boogie 2026')).toBe('boogie-2026')
    expect(slugOf('  Élodie  Dupré! ')).toBe('elodie-dupre')
    expect(slugOf('Boogie ', true)).toBe('boogie-')
  })
})

describe('uploading a montage — what is zipped', () => {
  it('puts the videos under videos/ and the edit at the top of one zip', async () => {
    const { groupDir, stem } = await upload()
    expect(contents(groupDir, `${stem}.videos.zip`)).toEqual([
      'videos/GX018570.MP4',
      'videos/GX018571.MP4',
      `${stem}.edit.json`
    ])
  })

  it('makes one full zip, with videos/ and photos/, when both are zipped together', async () => {
    const { groupDir, stem, uploads } = await upload(
      {},
      {
        zips: [{ ending: 'full', parts: ['videos', 'photos', 'project'] }],
        placed: { 'zip:full': ['Backup'], film: ['Passengers'] }
      }
    )
    expect(contents(groupDir, `${stem}.full.zip`)).toEqual([
      'videos/GX018570.MP4',
      'videos/GX018571.MP4',
      'photos/luc_favre_20260802_113000.jpg',
      'photos/luc_favre_20260802_113001.jpg',
      `${stem}.edit.json`
    ])
    expect(into(uploads, '/Backup/luc-favre')).toEqual([`${stem}.full.zip`])
  })

  it('puts the same part into several zips, each named by the ending it was given', async () => {
    const { groupDir, stem, uploads } = await upload(
      {},
      {
        zips: [
          { ending: 'full', parts: ['videos', 'photos', 'project'] },
          { ending: 'passenger', parts: ['film', 'photos'] }
        ],
        placed: { 'zip:full': ['Backup'], 'zip:passenger': ['Passengers'] }
      }
    )
    expect(contents(groupDir, `${stem}.passenger.zip`)).toEqual([
      'photos/luc_favre_20260802_113000.jpg',
      'photos/luc_favre_20260802_113001.jpg',
      `${stem}.mp4`
    ])
    expect(into(uploads, '/Backup/luc-favre')).toEqual([`${stem}.full.zip`])
    expect(into(uploads, '/SkyDock/Passengers/luc-favre')).toEqual([`${stem}.passenger.zip`])
  })

  it('sends the originals as they are, under videos/, when they are not zipped', async () => {
    const { uploads } = await upload(
      {},
      {
        zips: [],
        placed: { videos: ['Backup'], film: ['Passengers'] }
      }
    )
    expect(into(uploads, '/Backup/luc-favre/videos')).toEqual(['GX018570.MP4', 'GX018571.MP4'])
  })
})

describe('a montage upload under way', () => {
  it('lists every file of every destination before the first is sent, and counts over them all', async () => {
    const counted: string[] = []
    const server = await startUploadServer(() => {
      const { done, total } = uploadingNow() ?? {}
      counted.push(`${done}/${total}`)
    })
    const built = scene()
    stubDsm()
    process.env.SKYDOCK_CONFIG_DIR = path.join(built.outputDir, 'config')
    await saveNasSession({ hostname: server.url, username: 'u', sessionId: 'sid' })
    try {
      await runUpload({ label: 'Luc Favre' }, (sending) =>
        uploadMontage({
          outputDir: built.outputDir,
          manifest: built.manifest,
          group: built.group,
          session: session(server.url),
          plan: { ...PLAN, placed: { ...PLAN.placed, film: ['Passengers', 'Backup'] } },
          sending
        })
      )

      expect(counted).toEqual(['0/5', '1/5', '2/5', '3/5', '4/5', '5/5'])
    } finally {
      await server.close()
    }
  })
})

describe('cancelling a montage upload', () => {
  it('stops sending at once, and records nothing', async () => {
    const built = scene()
    const server = await startUploadServer(() => cancelUploading())
    stubDsm()
    process.env.SKYDOCK_CONFIG_DIR = path.join(built.outputDir, 'config')
    await saveNasSession({ hostname: server.url, username: 'u', sessionId: 'sid' })
    try {
      const upload = runUpload({ label: 'Luc Favre' }, () =>
        uploadMontage({
          outputDir: built.outputDir,
          manifest: built.manifest,
          group: built.group,
          session: session(server.url),
          plan: PLAN
        })
      )

      await expect(upload).rejects.toBeInstanceOf(UploadCancelled)
      await whenUploaded()
      expect(server.uploads.filter((u) => u.name !== 'skydock-origins.json')).toEqual([])
      expect(built.group.uploaded).toBeUndefined()
    } finally {
      await server.close()
    }
  })
})

describe('uploading a montage — what is refused', () => {
  const fails = async (options: SceneOptions, plan: SendPlan = PLAN) => {
    try {
      await upload(options, plan)
      return null
    } catch (e) {
      return e instanceof Error ? e.message : String(e)
    }
  }

  it('refuses a jump with no name', async () => {
    expect(await fails({ noPassenger: true })).toMatch(/give it a name/)
  })

  it('needs nothing processed when the board changed none of its files', async () => {
    expect(await fails({ processed: false, turned: false })).toBeNull()
  })

  it('names the film it looked for when the render has not happened', async () => {
    expect(await fails({ film: null })).toMatch(/Render the film first/)
  })

  it('refuses to choose between several films', async () => {
    const built = scene({ film: 'take one.mp4' })
    fs.writeFileSync(path.join(built.groupDir, 'take two.mp4'), Buffer.alloc(8))
    const server = await startUploadServer()
    stubDsm()
    process.env.SKYDOCK_CONFIG_DIR = path.join(built.outputDir, 'config')
    await saveNasSession({ hostname: server.url, username: 'u', sessionId: 'sid' })
    await expect(
      uploadMontage({
        outputDir: built.outputDir,
        manifest: built.manifest,
        group: built.group,
        session: session(server.url),
        plan: PLAN
      })
    ).rejects.toThrow(/Several films here/)
    await server.close()
  })

  it('refuses a destination that has no folder on the storage yet', async () => {
    expect(await fails({}, { ...PLAN, placed: { ...PLAN.placed, film: ['Yverdon'] } })).toMatch(
      /Choose a NAS folder for Yverdon/
    )
  })

  it('refuses when nothing was put anywhere', async () => {
    expect(await fails({}, { ...PLAN, placed: {} })).toMatch(/at least one thing/)
  })
})

describe('uploading a montage — the awkward cases', () => {
  it('adopts a film rendered under a different name, and sends it named after the montage', async () => {
    const { uploads, groupDir, stem } = await upload({ film: 'GARGASSON Donald.mp4' })
    expect(fs.existsSync(path.join(groupDir, 'luc_favre_20260802.mp4'))).toBe(true)
    expect(uploads.map((u) => u.name)).toContain(`${stem}.mp4`)
  })

  it('uploads a montage whose camera died, with no film at all', async () => {
    const { uploads } = await upload({ film: null, videos: 0 })
    expect(into(uploads, '/SkyDock/Passengers/luc-favre/photos')).toHaveLength(2)
    expect(uploads.some((u) => u.name.endsWith('.mp4'))).toBe(false)
  })
})

describe('what the board knows of a montage’s edit and film', () => {
  it('sees the edit and the film once they are there', async () => {
    const { outputDir, manifest, group } = scene()
    const found = await montageArtifacts(outputDir, group)
    expect(found.edit).toBe(true)
    expect(found.film?.size).toBe(128)
    expect((await statMontageArtifacts(manifest, outputDir)).g1.edit).toBe(true)
  })

  it('reports no film before the render', async () => {
    const { outputDir, group } = scene({ film: null })
    expect((await montageArtifacts(outputDir, group)).film).toBeNull()
  })

  it('leaves a jump that is not a montage out of it', async () => {
    const { outputDir, manifest } = scene({ noPassenger: true })
    expect(await statMontageArtifacts(manifest, outputDir)).toEqual({})
  })
})

describe('sending picked files', () => {
  const NAME = 'Boogie 2026'
  const send = async (
    plan: SendPlan,
    pick: (files: ManifestFile[]) => ManifestFile[] = (files) => files
  ) => {
    const built = scene()
    const server = await startUploadServer()
    stubDsm()
    process.env.SKYDOCK_CONFIG_DIR = path.join(built.outputDir, 'config')
    await saveNasSession({ hostname: server.url, username: 'u', sessionId: 'sid' })
    const files = pick(built.group.files)
    const before = JSON.stringify(built.manifest)
    try {
      const result = await uploadFiles({
        outputDir: built.outputDir,
        manifest: built.manifest,
        files,
        name: NAME,
        session: session(server.url),
        plan
      })
      const uploads = server.uploads.filter((u) => u.name !== 'skydock-origins.json')
      return { ...built, files, result, uploads, stem: stemFor(NAME, files), before }
    } finally {
      await server.close()
    }
  }

  it('makes the zip once and sends it to every destination it was put in, in the folder named after the send', async () => {
    const { uploads, stem, outputDir } = await send({
      zips: [{ ending: '', parts: ['videos', 'photos'] }],
      placed: { 'zip:': ['Backup', 'Passengers'] }
    })
    expect(into(uploads, '/Backup/boogie-2026')).toEqual([`${stem}.zip`])
    expect(into(uploads, '/SkyDock/Passengers/boogie-2026')).toEqual([`${stem}.zip`])
    const contents = JSON.parse(
      fs.readFileSync(path.join(outputDir, '.send', 'boogie-2026', `${stem}.zip.contents`), 'utf-8')
    ) as string[]
    expect(contents.sort()).toEqual([
      'photos/G0042000.JPG',
      'photos/G0042001.JPG',
      'videos/GX018570.MP4',
      'videos/GX018571.MP4'
    ])
  })

  it('sends the files as they are, under videos/ and photos/, when they are not zipped', async () => {
    const { uploads } = await send({ zips: [], placed: { videos: ['Backup'], photos: ['Backup'] } })
    expect(into(uploads, '/Backup/boogie-2026/videos')).toEqual(['GX018570.MP4', 'GX018571.MP4'])
    expect(into(uploads, '/Backup/boogie-2026/photos')).toEqual(['G0042000.JPG', 'G0042001.JPG'])
  })

  it('asks for no link, and writes nothing onto the files', async () => {
    const { result, manifest, before } = await send({
      zips: [],
      placed: { videos: ['Passengers'] }
    })
    expect(result.shareUrls).toEqual([])
    expect(JSON.stringify(manifest)).toBe(before)
  })

  it('leaves out a picked file that is no longer there, and sends the rest', async () => {
    const { uploads } = await send({ zips: [], placed: { videos: ['Backup'] } }, (files) => {
      fs.rmSync(files[0]!.path)
      return files
    })
    expect(into(uploads, '/Backup/boogie-2026/videos')).toEqual(['GX018571.MP4'])
  })

  it('is refused when nothing is put anywhere', async () => {
    await expect(send({ zips: [], placed: {} })).rejects.toThrow(/at least one thing/)
  })
})
