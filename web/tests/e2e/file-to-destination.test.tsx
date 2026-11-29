import { createElement } from 'react'
import { createRoutesStub } from 'react-router'
import { describe, expect, test, vi } from 'vitest'
import { render } from 'vitest-browser-react'
import { page, userEvent } from 'vitest/browser'

import Board from '../../app/routes/board'
import { boardRoute } from './board-route'

const AT = Math.floor(new Date(2026, 7, 1, 10, 0, 0).getTime() / 1000)

const file = (id: string, mtime: number) => ({
  id,
  path: `/o/${id}.MP4`,
  filename: `${id}.MP4`,
  size: 1,
  mtime
})

const board = {
  groups: [{ id: 'g1', label: 'g1', day: '01.08.2026', files: [file('plane', AT), file('luc', AT + 60)] }],
  looseFiles: [],
  destinations: [{ name: 'Yverdon' }],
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

const yverdon = () =>
  page.getByRole('navigation', { name: 'Folders' }).getByRole('link', { name: /Yverdon/ })
const heading = () => page.getByRole('heading', { level: 1, name: /^Yverdon/ })
const settled = () => new Promise((resolve) => setTimeout(resolve, 600))
const here = () => page.getByRole('heading', { level: 1, name: /^Fresh files/ })

describe('dropping on a destination', () => {
  test('files a file there and stays on the page it was dropped from', async () => {
    await renderBoard()
    await userEvent.click(page.getByRole('button', { name: /^Jump 1, / }))

    await userEvent.dragAndDrop(page.getByRole('button', { name: /luc\.MP4/ }).first(), yverdon())

    await vi.waitFor(() =>
      expect(requests).toContainEqual(
        expect.objectContaining({ intent: 'move-files', destination: 'Yverdon' })
      )
    )
    await settled()
    await expect.element(here()).toBeVisible()
    await expect.element(heading()).not.toBeInTheDocument()
  })

  test('files a whole jump there and stays on the page it was dropped from', async () => {
    await renderBoard()

    await userEvent.dragAndDrop(page.getByRole('button', { name: /^Jump 1, / }), yverdon())

    await vi.waitFor(() =>
      expect(requests).toContainEqual(expect.objectContaining({ intent: 'save-groups' }))
    )
    await settled()
    await expect.element(here()).toBeVisible()
    await expect.element(heading()).not.toBeInTheDocument()
  })
})
