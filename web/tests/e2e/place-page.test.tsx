import { createElement } from 'react'
import { createRoutesStub } from 'react-router'
import { afterEach, describe, expect, test, vi } from 'vitest'
import { render } from 'vitest-browser-react'
import { page, userEvent } from 'vitest/browser'

import { placeHref } from '../../app/helpers/places'
import { speak } from '../../app/i18n'
import { boardOf, boardRoute } from './board-route'


const AT = Math.floor(new Date(2026, 7, 1, 10, 0, 0).getTime() / 1000)
const DIR = '/SkyDock/Yverdon'

const file = (id: string, mtime = AT, more: Record<string, unknown> = {}) => ({
  id,
  path: `/o/${id}.MP4`,
  filename: `${id}.MP4`,
  size: 1,
  mtime,
  ...more
})

const montage = (id: string, name: string, more: Record<string, unknown> = {}) => ({
  id,
  label: id,
  day: '01.08.2026',
  montageJump: true,
  passenger: { firstname: name, lastname: 'Favre' },
  files: [file(`${id}a`)],
  ...more
})

const connected = {
  destinations: [{ name: 'Yverdon', path: DIR }],
  nas: { connected: true, hostname: 'nas.local', backupFolder: '/Backup' }
}

const film = (name: string, dir: string) => ({
  name,
  path: `${dir}/${name}`,
  size: 1_000_000,
  mtime: AT,
  kind: 'video',
  shot: null,
  shareUrl: null
})

const sentTo = (name: string, dir: string) => ({
  at: AT,
  sent: [{ name, holds: ['film'], to: [dir], size: 1_000_000 }]
})

const LISTED: Record<string, unknown> = {
  Yverdon: { ok: true, dir: DIR, files: [film('up_there.mp4', DIR)] },
  m1: { ok: true, dir: '/A/luc', files: [film('one.mp4', '/A/luc')] },
  m2: { ok: true, dir: '/B/luc', files: [film('two.mp4', '/B/luc')] }
}

const NOT_YET = { ok: false, reason: 'This montage has not been uploaded yet.' }

const inBin = (name: string) => ({ path: `/bin/x/${name}`, name, size: 1, mtime: AT })

const BIN = {
  dir: '/bin',
  batches: [{ folder: 'x', from: 'fresh', at: AT, files: [inBin('GX01.MP4'), inBin('DJI_02.MP4')] }]
}

let stream: { onmessage: ((message: { data: string }) => void) | null } | null = null

const open = async (at: string, board: Record<string, unknown>) => {
  const realFetch = window.fetch.bind(window)
  vi.stubGlobal('fetch', async (url: string | URL, init?: RequestInit) => {
    const asked = String(url)
    if (asked.includes('/api/storage-folder'))
      return Response.json(
        Object.entries(LISTED).find(([where]) => asked.includes(where))?.[1] ?? NOT_YET
      )
    if (asked.includes('/api/bin')) return Response.json(BIN)
    if (asked.includes('/api/camera'))
      return Response.json({ success: false, globalErrors: ['The camera’s switch could not be saved.'] })
    return realFetch(url, init)
  })
  vi.stubGlobal(
    'EventSource',
    class {
      onmessage: ((message: { data: string }) => void) | null = null
      close = () => {}
      constructor() {
        stream = this
      }
    }
  )
  const Stub = createRoutesStub([
    boardRoute(() => boardOf(board)),
    { path: '/api/manifest', action: async () => ({ groups: [] }) },
    { path: '/api/remote-files', loader: () => ({ ok: false, reason: 'test' }) }
  ])
  await render(createElement(Stub, { initialEntries: [at] }))
}

afterEach(() => {
  vi.unstubAllGlobals()
  speak('en')
})

const details = () => page.getByRole('complementary', { name: 'Details' })
const onTheStorage = () =>
  userEvent.click(
    page.getByRole('group', { name: 'Where to look' }).getByRole('button', { name: 'On the storage' })
  )

describe('a destination’s storage tab', () => {
  test('leaves the files of this machine alone, which are not on screen there', async () => {
    await open('/dropzone/Yverdon', {
      ...connected,
      looseFiles: ['a', 'b'].map((id) => file(id, AT, { destination: 'Yverdon' }))
    })
    await expect.element(page.getByText('a.MP4').first()).toBeVisible()

    await onTheStorage()
    await expect.element(page.getByText('up_there.mp4')).toBeVisible()
    await userEvent.keyboard('{Control>}a{/Control}{Delete}')

    await expect.element(page.getByRole('dialog')).not.toBeInTheDocument()
    await expect.element(details().getByRole('heading', { name: '2 files' })).not.toBeInTheDocument()
  })
})

describe('a montage’s page', () => {
  test('says nothing of the storage while it has not been uploaded', async () => {
    await open('/montage/Luc%20Favre', { ...connected, groups: [montage('m1', 'Luc')] })

    await expect.element(page.getByRole('heading', { name: 'Its files' })).toBeVisible()
    await expect.element(page.getByRole('alert')).not.toBeInTheDocument()
    await expect.element(page.getByRole('region', { name: 'On the storage' })).not.toBeInTheDocument()
  })

  test('has no ⋯ menu once the montage is freed, since nothing can be done to it here', async () => {
    await open('/montage/Luc%20Favre', {
      ...connected,
      groups: [
        montage('m1', 'Luc', {
          uploaded: sentTo('one.mp4', '/A/luc'),
          freed: { at: AT, bytes: 1 },
          files: [file('m1a', AT, { freed: true })]
        })
      ]
    })

    await expect.element(page.getByRole('heading', { name: 'Only on the storage now' })).toBeVisible()
    await expect.element(page.getByRole('button', { name: 'More' })).not.toBeInTheDocument()
  })

  test('plays the film of each of its jumps from the storage, wherever each went', async () => {
    await open('/montage/Luc%20Favre', {
      ...connected,
      groups: [
        montage('m1', 'Luc', { uploaded: sentTo('one.mp4', '/A/luc') }),
        montage('m2', 'Luc', { uploaded: sentTo('two.mp4', '/B/luc') })
      ]
    })

    await onTheStorage()

    await expect.element(page.getByText('two.mp4')).toBeVisible()
    await expect.poll(() => page.getByRole('button', { name: 'Watch' }).elements().length).toBe(2)
  })

  test('says its next step in the language the app is in', async () => {
    speak('fr')
    await open('/montage/Luc%20Favre', { groups: [montage('m1', 'Luc')] })

    await expect
      .element(page.getByRole('navigation').getByText('à monter').first())
      .toBeVisible()
    expect(document.body.textContent).not.toContain('to edit')
  })
})

describe('a jump’s card while a name is searched', () => {
  test('keeps saying when the jump started, not the file that was found', async () => {
    const jump = { id: 'g1', label: 'g1', day: '01.08.2026', files: [file('early'), file('later', AT + 600)] }
    await open(placeHref({ kind: 'sort' }, { by: 'jump', find: 'later' }), { groups: [jump] })

    await expect
      .element(page.getByRole('button', { name: /^Jump 1, 1 August 2026 10:00, 1 video/ }))
      .toBeVisible()
  })
})

describe('the files of the jump that is open', () => {
  const twins = (jump: string, count: number, from: number) =>
    Array.from({ length: count }, (_, n) =>
      file(`${jump}${Math.floor(n / 2)}`, from + n, {
        path: `/o/${jump}_${n}.MP4`,
        filename: `${jump}_${n}.MP4`
      })
    )
  const card = (name: RegExp) => page.getByRole('button', { name })
  const listed = (jump: string) =>
    document.querySelectorAll(`section[aria-label="${jump}"] [role=button][data-file]`).length

  test('are its own only, from the first page of the list, when another jump was open before', async () => {
    const jump = (id: string, count: number, from: number) => ({
      id,
      label: id,
      day: '01.08.2026',
      files: twins(id, count, from)
    })
    await open(placeHref({ kind: 'sort' }, { by: 'jump' }), {
      groups: [jump('a', 130, AT), jump('b', 60, AT + 7200)]
    })
    await userEvent.click(card(/^Jump 1, /))
    const all = card(/^Show all 130$/)
    await expect.element(all).toBeInTheDocument()
    ;(all.element() as HTMLElement).focus()
    await userEvent.keyboard('{Enter}')
    await expect.poll(() => listed('Jump 1')).toBe(130)

    await userEvent.click(card(/^Jump 2, /))

    await expect.element(page.getByText('b_59.MP4')).toBeVisible()
    expect(listed('Jump 2')).toBe(40)
    expect(document.querySelector('section[aria-label="Jump 2"]')?.textContent).not.toContain('a_')
  })
})

describe('the bin', () => {
  test('narrows what it lists by name', async () => {
    await open('/bin', {})
    await expect.element(page.getByText('DJI_02.MP4')).toBeVisible()

    await userEvent.fill(page.getByRole('textbox', { name: 'Find a file' }), 'gx01')

    await expect.element(page.getByText('GX01.MP4')).toBeVisible()
    await expect.element(page.getByText('DJI_02.MP4')).not.toBeInTheDocument()
  })

  test('does not say above its files that it holds none', async () => {
    await open('/bin', {})

    await expect.element(page.getByText('2 files', { exact: false }).first()).toBeVisible()
    expect(document.body.textContent).not.toContain('0 files')
  })
})

describe('a dialog', () => {
  test('still closes with Escape after a click on its own text', async () => {
    await open('/', { groups: [{ id: 'g1', label: 'g1', day: '01.08.2026', files: [file('a')] }] })
    await userEvent.click(page.getByRole('button', { name: 'More' }))
    await userEvent.click(page.getByRole('button', { name: 'Reset Fresh files…' }))
    await userEvent.click(page.getByRole('dialog').getByRole('heading').first())

    await userEvent.keyboard('{Escape}')

    await expect.element(page.getByRole('dialog')).not.toBeInTheDocument()
  })
})

describe('an upload going that this page did not ask for', () => {
  const PROCESSED = { path: '/p/Yverdon/a.mp4', size: 1, at: AT, source: { id: 'a', size: 1, mtime: AT } }
  const ready = {
    ...connected,
    destinations: [{ name: 'Yverdon', path: DIR }, { name: 'Colombier', path: '/SkyDock/Colombier' }],
    looseFiles: [file('a', AT, { destination: 'Yverdon', processed: PROCESSED })],
    outputs: { a: { exists: true, size: 1 } }
  }
  const uploading = (destination: string, more: Record<string, unknown> = {}) =>
    stream?.onmessage?.({
      data: JSON.stringify({
        kind: 'job',
        id: 'u1',
        type: 'upload',
        label: destination,
        stage: 'working',
        done: 0,
        total: 1,
        groupIds: [],
        destinations: [destination],
        ...more
      })
    })

  test('is said on its own page, where nothing is offered to upload again until it ends', async () => {
    await open('/dropzone/Yverdon', ready)
    const upload = page.getByRole('button', { name: 'Upload 1 file' })
    await expect.element(upload).toBeEnabled()

    uploading('Yverdon')

    await expect.element(page.getByRole('button', { name: 'Uploading…' })).toBeDisabled()

    uploading('Yverdon', { stage: 'done' })

    await expect.element(upload).toBeEnabled()
  })

  test('holds Upload everywhere else too, saying what is being uploaded', async () => {
    await open('/dropzone/Yverdon', ready)
    const upload = page.getByRole('button', { name: 'Upload 1 file' })
    await expect.element(upload).toBeEnabled()

    uploading('Colombier')

    await expect.element(upload).toBeDisabled()
    await expect
      .element(upload)
      .toHaveAttribute('title', 'Uploading Colombier — wait for it, or cancel it')
  })
})

describe('a camera’s switch', () => {
  test('says why when it could not be saved', async () => {
    await open('/camera/name:GOPRO', {})
    await expect.poll(() => stream?.onmessage).toBeTruthy()
    stream?.onmessage?.({
      data: JSON.stringify({
        kind: 'cameras',
        mounted: [],
        known: [{ key: 'name:GOPRO', name: 'GOPRO', lastSeen: AT, auto: false }]
      })
    })

    await userEvent.click(page.getByText('Copy new files automatically'))

    await expect.element(page.getByText('The camera’s switch could not be saved.')).toBeVisible()
  })
})
