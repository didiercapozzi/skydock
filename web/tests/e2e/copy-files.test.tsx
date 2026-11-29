import { createElement } from 'react'
import { createRoutesStub } from 'react-router'
import { describe, expect, test, vi } from 'vitest'
import { render } from 'vitest-browser-react'
import { page, userEvent } from 'vitest/browser'

import Board from '../../app/routes/board'
import { boardRoute } from './board-route'

const AT = Math.floor(new Date(2026, 7, 1, 10, 0, 0).getTime() / 1000)

const file = (id: string, mtime: number, over: Record<string, unknown> = {}) => ({
  id,
  path: `/o/${id}.MP4`,
  filename: `${id}.MP4`,
  size: 1,
  mtime,
  ...over
})

const board = {
  groups: [
    { id: 'g1', label: 'g1', day: '01.08.2026', files: [file('plane', AT), file('luc', AT + 60)] },
    {
      id: 'g2',
      label: 'g2',
      day: '01.08.2026',
      files: [file('plane~1', AT + 7000, { copyOf: 'plane', path: '/o/plane.MP4' }), file('ana', AT + 7200)]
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
  nas: { connected: false, hostname: null, backupFolder: null }
}

const requests: unknown[] = []

const renderBoard = async () => {
  requests.length = 0
  const Stub = createRoutesStub([
    boardRoute(() => board),
    {
      path: '/api/manifest',
      action: async ({ request }) => {
        requests.push(await request.json())
        return { ok: true }
      }
    }
  ])
  await render(createElement(Stub, { initialEntries: ['/'] }))
  await userEvent.click(page.getByRole('group', { name: 'Group' }).getByRole('button', { name: 'By jump' }))
}

const row = (name: string) => page.getByRole('button', { name: new RegExp(name) }).first()
const card = (name: RegExp) => page.getByRole('button', { name })

describe('dropping files on another jump', () => {
  test('copies them there when alt is held, leaving them where they were', async () => {
    await renderBoard()
    await userEvent.click(card(/^Jump 1, /))

    await userEvent.keyboard('{Alt>}')
    await userEvent.dragAndDrop(row('luc\\.MP4'), card(/^Jump 2, /))
    await userEvent.keyboard('{/Alt}')

    await vi.waitFor(() =>
      expect(requests).toContainEqual({ intent: 'copy-files', fileIds: ['luc'], targetGroupId: 'g2' })
    )
    expect(requests.some((r) => (r as { intent: string }).intent === 'move-files')).toBe(false)
  })

  test('moves them there with no key held, as it always did', async () => {
    await renderBoard()
    await userEvent.click(card(/^Jump 1, /))

    await userEvent.dragAndDrop(row('luc\\.MP4'), card(/^Jump 2, /))

    await vi.waitFor(() =>
      expect(requests).toContainEqual({ intent: 'move-files', fileIds: ['luc'], targetGroupId: 'g2' })
    )
  })
})

describe('a jump holding a copy from earlier', () => {
  test('keeps its own start on its card, and its own number', async () => {
    const earlier = {
      ...board,
      groups: [
        board.groups[0],
        {
          ...board.groups[1],
          files: [
            file('plane~1', AT - 3600, { copyOf: 'plane', path: '/o/plane.MP4' }),
            file('ana', AT + 7200)
          ]
        }
      ]
    }
    const Stub = createRoutesStub([boardRoute(() => earlier)])
    await render(createElement(Stub, { initialEntries: ['/'] }))
    await userEvent.click(page.getByRole('group', { name: 'Group' }).getByRole('button', { name: 'By jump' }))

    await expect.element(card(/^Jump 2, 1 August 2026 12:00/)).toBeInTheDocument()
  })
})

describe('a copy in a jump', () => {
  test('says on the file that it is one', async () => {
    await renderBoard()
    await userEvent.click(card(/^Jump 2, /))

    await expect.element(page.getByText('⧉ copy')).toBeInTheDocument()
  })
})
