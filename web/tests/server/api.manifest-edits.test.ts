import * as fs from 'node:fs'
import * as path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { fileStatus, getGroupProcessedDir, loadManifestAsync, saveManifest } from '@skydock/scripts'
import type { Manifest, ManifestFile, ManifestGroup } from '@skydock/scripts'
import { editPathOf, firstEdit, saveEdit } from '../../../packages/skydock-scripts/src/filmEdit'
import { montageClips } from '../../../packages/skydock-scripts/src/montageClips'
import { action } from '../../app/routes/api.manifest'
import { whyUploaded } from '../../app/helpers/closed'
import { fileFacts } from '../../app/helpers/status'
import { createTmpDir, routeArgs } from './fixtures'

const AT = Math.floor(new Date(2026, 7, 1, 10, 0, 0).getTime() / 1000)

const reframe = { keys: [{ at: 0, yaw: 20, pitch: 0, roll: 0, fov: 90 }] }
const follow = { start: 0, end: 1, keys: [{ at: 0, yaw: 20, pitch: 0 }] }

type Answer = {
  success?: boolean
  globalErrors?: string[]
  groups: ManifestGroup[]
}

let dir: string
let was: Record<string, string | undefined>

beforeEach(() => {
  dir = createTmpDir('skydock-api-manifest-edits-')
  was = {
    SKYDOCK_OUTPUT_DIR: process.env.SKYDOCK_OUTPUT_DIR,
    SKYDOCK_CONFIG_DIR: process.env.SKYDOCK_CONFIG_DIR
  }
  process.env.SKYDOCK_OUTPUT_DIR = dir
  process.env.SKYDOCK_CONFIG_DIR = dir
})

afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true })
  for (const [key, value] of Object.entries(was))
    if (value === undefined) delete process.env[key]
    else process.env[key] = value
})

const file = (id: string, over: Partial<ManifestFile> = {}): ManifestFile => {
  const where = path.join(dir, 'original_files', `${id}.mp4`)
  fs.mkdirSync(path.dirname(where), { recursive: true })
  fs.writeFileSync(where, id)
  return { path: where, size: id.length, mtime: AT, filename: `${id}.mp4`, id, ...over }
}

const processed = (one: ManifestFile): ManifestFile => {
  const made = path.join(dir, 'processed', 'Yverdon', `${one.id}_made.mp4`)
  fs.mkdirSync(path.dirname(made), { recursive: true })
  fs.writeFileSync(made, 'made')
  return {
    ...one,
    processed: {
      path: made,
      size: 4,
      at: 1,
      source: { id: one.id, size: one.size, mtime: one.mtime }
    }
  }
}

const manifestPath = () => path.join(dir, 'manifest.json')

const write = async (files: ManifestFile[], groups: ManifestGroup[] = []) => {
  const manifest: Manifest = {
    version: 1,
    createdAt: 'x',
    files,
    groups,
    destinations: [{ name: 'Yverdon' }, { name: 'Sion' }]
  }
  await saveManifest(manifestPath(), manifest)
}

const send = async (body: Record<string, unknown>) =>
  (await action(
    routeArgs(
      new Request('http://localhost/api/manifest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      })
    ) as never
  )) as unknown as Answer

describe('a follow on a loose file', () => {
  it('is kept with the file', async () => {
    const loose = file('a')
    await write([loose])

    await send({ intent: 'save-groups', groups: [], fileUpdates: [{ ...loose, reframe, follow }] })

    expect((await loadManifestAsync(manifestPath()))!.files[0]!.follow).toEqual(follow)
  })

  it('cannot be changed once the file is on the storage', async () => {
    const loose = file('a', {
      uploaded: { remotePath: '/n/a.mp4', md5: 'x', size: 1, localPath: '/l', at: 1 }
    })
    await write([loose])

    const said = await send({
      intent: 'save-groups',
      groups: [],
      fileUpdates: [{ ...loose, follow }]
    })

    expect(said.globalErrors).toEqual([whyUploaded()])
  })
})

describe('what a save answers', () => {
  const jump = (files: ManifestFile[], over: Partial<ManifestGroup> = {}): ManifestGroup => ({
    id: 'g1',
    label: 'jump',
    day: '01.08.2026',
    destination: 'Yverdon',
    files,
    ...over
  })

  it('no longer says a copy of a jump that moved to another place', async () => {
    const one = processed(file('a'))
    await write([one], [jump([one])])

    const said = await send({
      intent: 'save-groups',
      groups: [jump([one], { destination: 'Sion' })]
    })

    expect(said.groups[0]!.files[0]!.processed).toBeUndefined()
  })

  it('says a jump is processed from its files, once one is changed no longer so', async () => {
    const one = processed(file('a'))
    await write([one], [jump([one])])

    const current = await send({ intent: 'save-groups', groups: [jump([one])] })
    const aimed = await send({
      intent: 'save-groups',
      groups: [jump([{ ...one, reframe }])]
    })

    expect(current.groups[0]!.files.map((f) => fileStatus(f))).toEqual(['processed'])
    expect(aimed.groups[0]!.files.map((f) => fileStatus(f))).toEqual(['local'])
  })
})

describe('the board’s word on a processed file with a follow', () => {
  it('is that it is processed', () => {
    const one = processed(file('a', { reframe, follow }))
    one.processed!.source = { ...one.processed!.source, reframe, follow }

    expect(fileFacts({ outputs: {}, remote: null }).statusOf(one)).toBe('processed')
  })
})

describe('correcting the time of a montage whose film is edited', () => {
  const montage = async () => {
    const files = [file('a'), file('b', { mtime: AT + 60 })]
    const group: ManifestGroup = {
      id: 'g1',
      label: 'jump',
      day: '01.08.2026',
      montageJump: true,
      passenger: { firstname: 'Luc', lastname: 'Favre' },
      files
    }
    await write(files, [group])
    const sources = montageClips(group, dir).map((clip) => ({
      name: clip.name,
      path: clip.file.path,
      play: clip.file.path,
      seconds: 5,
      sound: false,
      marks: []
    }))
    await saveEdit(editPathOf(dir, group), firstEdit(group, sources))
    return group
  }

  const editNames = async () => {
    const group = (await loadManifestAsync(manifestPath()))!.groups[0]!
    const edit = JSON.parse(fs.readFileSync(editPathOf(dir, group), 'utf8')) as {
      clips: Array<{ name: string }>
    }
    return {
      edit: edit.clips.map((clip) => clip.name),
      montage: montageClips(group, dir).map((clip) => clip.name),
      group
    }
  }

  it.each([
    ['an hour', 3600],
    ['a day', 86_400]
  ])('by %s keeps the edit, which calls the clips by their new names', async (_by, shift) => {
    const before = await montage()
    const old = montageClips(before, dir).map((clip) => clip.name)

    await send({ intent: 'shift-group-time', groupId: 'g1', anchorEpoch: AT + shift })

    const now = await editNames()
    expect(now.montage).not.toEqual(old)
    expect(now.edit).toEqual(now.montage)
  })

  it('of one file keeps the edit calling it by its new name', async () => {
    await montage()

    await send({ intent: 'retime-file', fileIds: ['b'], anchorEpoch: AT + 120 })

    const now = await editNames()
    expect(now.edit).toEqual(now.montage)
  })

  it('of picked files keeps the edit calling them by their new names', async () => {
    const group = await montage()

    await send({ intent: 'gather-files-time', fileIds: ['a', 'b'], anchorEpoch: AT + 86_400 })

    const now = await editNames()
    expect(now.edit).toEqual(now.montage)
    expect(getGroupProcessedDir(dir, now.group).baseName).not.toBe(
      getGroupProcessedDir(dir, group).baseName
    )
  })
})
