import { createElement } from 'react'
import { createRoutesStub } from 'react-router'
import { describe, expect, test } from 'vitest'
import { render } from 'vitest-browser-react'
import { page, userEvent } from 'vitest/browser'

import { getFileUrl, getThumbUrl, getTrackUrl, setOutputRoot } from '../../app/components/utils'
import { boardRoute } from './board-route'

const OUTPUT = '/home/capo/Movies/SkyDock'
const AT = Math.floor(new Date(2026, 7, 1, 10, 0, 0).getTime() / 1000)

const shot = (name: string, at: number) => ({
  id: name,
  path: `${OUTPUT}/original_files/2026-08-01/${name}`,
  filename: name,
  size: 1,
  mtime: at
})

const clip = (id: string, at: number) => shot(`${id}.MP4`, at)

const board = {
  groups: [
    {
      id: 'g1',
      label: 'g1',
      day: '01.08.2026',
      files: [clip('one', AT), clip('two', AT + 30), shot('G0091.JPG', AT + 60)]
    }
  ],
  looseFiles: [],
  destinations: [],
  outputs: {},
  proxies: {},
  montages: {},
  remote: null,
  storage: null,
  hasManifest: true,
  processing: null,
  nas: { connected: false, hostname: null, backupFolder: null },
  outputDir: OUTPUT
}

describe('the pictures the board shows', () => {
  test('are asked for by the path inside the folder this machine works in', async () => {
    const Stub = createRoutesStub([boardRoute(() => board)])
    await render(createElement(Stub, { initialEntries: ['/'] }))
    await userEvent.click(page.getByRole('group', { name: 'Group' }).getByRole('button', { name: 'By jump' }))

    await userEvent.click(page.getByRole('button', { name: /^Jump 1, / }))
    await expect.element(page.getByText('two.MP4').first()).toBeInTheDocument()
    await expect
      .poll(() => [...document.querySelectorAll('img')].map((img) => img.getAttribute('src')))
      .toContain('/api/thumb/original_files/2026-08-01/two.MP4?seek=0.5&width=160')
  })

  test('ask for a photo at the size it is drawn at, not the whole of it', async () => {
    const Stub = createRoutesStub([boardRoute(() => board)])
    await render(createElement(Stub, { initialEntries: ['/'] }))
    await userEvent.click(page.getByRole('group', { name: 'Group' }).getByRole('button', { name: 'By jump' }))

    await userEvent.click(page.getByRole('button', { name: /^Jump 1, / }))
    await expect.element(page.getByText('G0091.JPG').first()).toBeInTheDocument()
    const drawn = () =>
      [...document.querySelectorAll('img')].map((img) => img.getAttribute('src') ?? '')
    await expect
      .poll(drawn)
      .toContain('/api/thumb/original_files/2026-08-01/G0091.JPG?seek=0.5&width=160')
  })

  test('cut a clip’s frame from its small copy, once it has one', async () => {
    const withProxy = {
      ...board,
      proxies: {
        [`${OUTPUT}/original_files/2026-08-01/two.MP4`]: {
          state: 'ready' as const,
          play: `${OUTPUT}/proxies/two.mp4`
        }
      }
    }
    const Stub = createRoutesStub([boardRoute(() => withProxy)])
    await render(createElement(Stub, { initialEntries: ['/'] }))
    await userEvent.click(page.getByRole('group', { name: 'Group' }).getByRole('button', { name: 'By jump' }))

    await userEvent.click(page.getByRole('button', { name: /^Jump 1, / }))
    await expect.element(page.getByText('two.MP4').first()).toBeInTheDocument()
    const drawn = () =>
      [...document.querySelectorAll('img')].map((img) => img.getAttribute('src') ?? '')
    await expect.poll(drawn).toContain('/api/thumb/proxies/two.mp4?seek=0.5&width=160')
    expect(drawn()).toContain('/api/thumb/original_files/2026-08-01/one.MP4?seek=0.5&width=160')
    expect(drawn().some((src) => src.startsWith('/api/file/'))).toBe(false)
  })
})

describe('the address of a file', () => {
  test('holds whatever its name is made of', () => {
    setOutputRoot(OUTPUT)
    const odd = `${OUTPUT}/original_files/2026-08-01/Saut #3 100% ok?.MP4`

    const named = '/original_files/2026-08-01/Saut #3 100% ok?.MP4'
    const reached = (address: string) => {
      const { pathname, search } = new URL(address, 'http://localhost')
      return [decodeURIComponent(pathname), search]
    }
    expect(reached(getFileUrl(odd))).toEqual([`/api/file${named}`, ''])
    expect(reached(getTrackUrl(odd))).toEqual([`/api/track${named}`, ''])
    expect(reached(getThumbUrl(odd, 1))).toEqual([`/api/thumb${named}`, '?seek=1.0&width=80'])
  })

  test('is the whole of it for a file beside the work folder, however alike their names', () => {
    setOutputRoot(OUTPUT)
    expect(getFileUrl(`${OUTPUT} old/original_files/one.MP4`)).toBe(
      `/api/file${OUTPUT} old/original_files/one.MP4`
    )
  })

  test('is inside the work folder on Windows too, and a card there is reached by its letter', () => {
    setOutputRoot('C:\\Users\\Capo\\Videos\\SkyDock')
    expect(getFileUrl('C:\\Users\\Capo\\Videos\\SkyDock\\original_files\\one.MP4')).toBe(
      '/api/file/original_files/one.MP4'
    )
    expect(getThumbUrl('E:\\DCIM\\100GOPRO\\GX01.MP4', 1, 64)).toBe(
      '/api/thumb/E:/DCIM/100GOPRO/GX01.MP4?seek=1.0&width=64'
    )
    setOutputRoot(OUTPUT)
  })
})
