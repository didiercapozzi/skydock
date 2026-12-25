import { createElement } from 'react'
import { createRoutesStub } from 'react-router'
import { describe, expect, test } from 'vitest'
import { render } from 'vitest-browser-react'
import { page, userEvent } from 'vitest/browser'

import { boardRoute } from './board-route'

const AT = Math.floor(new Date(2026, 7, 1, 10, 0, 0).getTime() / 1000)

const file = (id: string, mtime: number) => ({
  id,
  path: `/o/${id}.MP4`,
  filename: `${id}.MP4`,
  size: 1,
  mtime
})

const PICKED = [file('plane', AT), file('exit', AT + 60)]
const LEFT = file('landing', AT + 600)

const EARLIER = {
  id: 'g1',
  label: 'g1',
  day: '01.08.2026',
  name: 'Morning load',
  files: [file('earlier', AT - 7200)]
}

const board = {
  groups: [EARLIER],
  looseFiles: [...PICKED, LEFT],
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

const renderBoard = async (answer: unknown) => {
  const Stub = createRoutesStub([
    boardRoute(() => board),
    { path: '/api/manifest', action: () => answer }
  ])
  await render(createElement(Stub, { initialEntries: ['/'] }))
  await userEvent.click(page.getByRole('group', { name: 'Group' }).getByRole('button', { name: 'By jump' }))
}

const pickThenMakeJump = async () => {
  for (const name of [/plane\.MP4/, /exit\.MP4/])
    await userEvent.click(page.getByRole('button', { name }).last(), {
      modifiers: ['ControlOrMeta']
    })
  await userEvent.click(page.getByRole('button', { name: /Make a jump of these/ }))
  await userEvent.click(page.getByRole('button', { name: 'Make the jump' }))
}

const makeJumpOfPicked = async () => {
  await userEvent.click(page.getByRole('button', { name: /^Loose files/ }))
  await pickThenMakeJump()
}

const card = (name: RegExp) => page.getByRole('button', { name })
const details = () => page.getByRole('complementary', { name: 'Details' })

describe('making a jump of files picked in Fresh files', () => {
  test('selects the new jump as soon as it is made', async () => {
    await renderBoard({
      groups: [
        EARLIER,
        { id: 'g-new', label: 'g-new', day: '01.08.2026', files: PICKED }
      ],
      looseFiles: [LEFT]
    })

    await makeJumpOfPicked()

    await expect.element(card(/^Jump 2, /)).toHaveAttribute('aria-pressed', 'true')
    await expect.element(details().getByRole('heading', { name: /^Jump 2/ })).toBeVisible()
  })

  test('shows the new jump beside the files when they are listed by day', async () => {
    await renderBoard({
      groups: [EARLIER, { id: 'g-new', label: 'g-new', day: '01.08.2026', files: PICKED }],
      looseFiles: [LEFT]
    })
    await userEvent.click(page.getByRole('button', { name: 'By day' }))

    await pickThenMakeJump()

    await expect.element(details().getByRole('heading', { name: /^Jump 2/ })).toBeVisible()
  })

  test('selects nothing when the jump could not be made', async () => {
    await renderBoard({ groups: [EARLIER], looseFiles: [...PICKED, LEFT] })

    await makeJumpOfPicked()

    await expect
      .element(page.getByRole('button', { name: /Make a jump of these/ }))
      .not.toBeInTheDocument()
    await expect.element(page.getByRole('region', { name: 'Loose files' })).toBeVisible()
    await expect.element(card(/^Morning load, /)).toHaveAttribute('aria-pressed', 'false')
  })
})
