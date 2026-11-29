import { createElement } from 'react'
import { createRoutesStub } from 'react-router'
import { describe, expect, test } from 'vitest'
import { render } from 'vitest-browser-react'
import { page, userEvent } from 'vitest/browser'

import { boardRoute } from './board-route'


const file = (id: string, mtime: number) => ({
  id,
  path: `/o/${id}.MP4`,
  filename: `${id}.MP4`,
  size: 1,
  mtime
})

const FIRST_DAY = Math.floor(new Date(2026, 7, 1, 10, 0, 0).getTime() / 1000)
const SECOND_DAY = Math.floor(new Date(2026, 7, 2, 10, 0, 0).getTime() / 1000)

const board = {
  groups: [
    { id: 'g1', label: 'g1', day: '01.08.2026', files: [file('first', FIRST_DAY)] },
    { id: 'g2', label: 'g2', day: '02.08.2026', files: [file('second', SECOND_DAY)] }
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

const renderFresh = async () => {
  const Stub = createRoutesStub([boardRoute(() => board)])
  await render(createElement(Stub, { initialEntries: ['/'] }))
}

const way = (name: string) => page.getByRole('group', { name: 'Group' }).getByRole('button', { name })

describe('looking at Fresh files by jump or by day', () => {
  test("opens by day, every day's files listed and no jump cards", async () => {
    await renderFresh()

    await expect.element(way('By day')).toHaveAttribute('aria-pressed', 'true')
    await expect.element(page.getByText('first.MP4').first()).toBeInTheDocument()
    await expect.element(page.getByRole('button', { name: /^Jump 1, / })).not.toBeInTheDocument()
  })

  test('by jump shows the jumps as cards and no files listed until one is chosen', async () => {
    await renderFresh()

    await userEvent.click(way('By jump'))

    await expect.element(page.getByRole('button', { name: /^Jump 1, / })).toBeInTheDocument()
    expect(document.body.textContent).not.toContain('first.MP4')
  })

  test('lists both days when asked by day', async () => {
    await renderFresh()

    await userEvent.click(way('By day'))

    await expect.element(page.getByText('first.MP4').first()).toBeInTheDocument()
    await expect.element(page.getByText('second.MP4').first()).toBeInTheDocument()
    await expect.element(page.getByRole('button', { name: /^Jump 1, / })).not.toBeInTheDocument()
  })

  test('beside its search it has the choice between By jump and By day, and By jump brings the cards back', async () => {
    await renderFresh()

    await userEvent.click(way('By jump'))
    await expect.element(page.getByRole('button', { name: /^Jump 1, / })).toBeInTheDocument()

    await userEvent.click(way('By day'))
    await expect.element(page.getByRole('button', { name: /^Jump 1, / })).not.toBeInTheDocument()
  })

  test('has no choice of one list, only jumps and days', async () => {
    await renderFresh()

    await expect.element(way('One list')).not.toBeInTheDocument()
  })
})
