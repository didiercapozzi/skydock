import { createElement } from 'react'
import { createRoutesStub } from 'react-router'
import { describe, expect, test } from 'vitest'
import { render } from 'vitest-browser-react'
import { page, userEvent } from 'vitest/browser'

import { boardRoute } from './board-route'

const AT = Math.floor(new Date(2026, 7, 1, 10, 0, 0).getTime() / 1000)
const clip = (id: string, at: number) => ({
  id,
  path: `/o/${id}.MP4`,
  filename: `${id}.MP4`,
  size: 1,
  mtime: at
})
const board = {
  groups: [
    { id: 'g1', label: 'g1', day: '01.08.2026', files: [clip('early', AT), clip('later', AT + 30)] }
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

describe('what the server says to a save', () => {
  test('is told when it refuses, and the board does not go on as if it were saved', async () => {
    await render(
      createElement(
        createRoutesStub([
          boardRoute(() => board),
          {
            path: '/api/manifest',
            action: () => ({
              success: false,
              status: 422,
              globalErrors: ['That folder is taken by another montage.']
            })
          }
        ]),
        { initialEntries: ['/'] }
      )
    )
    await userEvent.click(page.getByRole('button', { name: 'By jump' }))
    await userEvent.click(page.getByRole('button', { name: /^Jump 1,/ }))
    await userEvent.dblClick(page.getByRole('button', { name: /later\.MP4/ }).first())
    await userEvent.click(page.getByRole('button', { name: 'Turn', exact: true }))
    await userEvent.click(page.getByRole('button', { name: '↻ +90°' }))

    await userEvent.click(page.getByRole('button', { name: 'Save', exact: true }))

    await expect.element(page.getByText('That folder is taken by another montage.')).toBeVisible()
    await expect.element(page.getByRole('dialog', { name: 'Preview' })).toBeVisible()
    await expect.element(page.getByText('Unsaved changes')).toBeVisible()
  })

  test('is what the board shows, not its own copy of what it sent', async () => {
    await render(
      createElement(
        createRoutesStub([
          boardRoute(() => board),
          {
            path: '/api/manifest',
            action: () => ({
              groups: [{ ...board.groups[0]!, files: [clip('answered', AT)] }],
              looseFiles: []
            })
          }
        ]),
        { initialEntries: ['/'] }
      )
    )
    await userEvent.click(page.getByRole('button', { name: 'By jump' }))
    await userEvent.click(page.getByRole('button', { name: /^Jump 1,/ }))
    await userEvent.dblClick(page.getByRole('button', { name: /later\.MP4/ }).first())
    await userEvent.click(page.getByRole('button', { name: 'Turn', exact: true }))
    await userEvent.click(page.getByRole('button', { name: '↻ +90°' }))

    await userEvent.click(page.getByRole('button', { name: 'Save', exact: true }))

    await expect.element(page.getByRole('button', { name: /answered\.MP4/ }).first()).toBeVisible()
  })

})
