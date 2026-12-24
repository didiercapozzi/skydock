import { createElement, useState } from 'react'
import { createRoutesStub } from 'react-router'
import { afterEach, describe, expect, test, vi } from 'vitest'
import { render } from 'vitest-browser-react'
import { page, userEvent } from 'vitest/browser'

import { useSafeFetcher } from '../../app/helpers/routing'
import { boardOf, boardRoute } from './board-route'

const AT = Math.floor(new Date(2026, 7, 1, 10, 0, 0).getTime() / 1000)

const file = (id: string, mtime = AT) => ({
  id,
  path: `/o/${id}.MP4`,
  filename: `${id}.MP4`,
  size: 1,
  mtime
})

const montage = (id: string, firstname: string, files: ReturnType<typeof file>[]) => ({
  id,
  label: id,
  day: '01.08.2026',
  montageJump: true,
  passenger: { firstname, lastname: '' },
  files
})

type Asked = { intent: string; fileIds?: string[] }

const asked: Asked[] = []

const mount = (
  shown: ReturnType<typeof boardOf> & Record<string, unknown>,
  answer: (one: Asked) => unknown,
  at = '/fresh'
) =>
  render(
    createElement(
      createRoutesStub([
        boardRoute(() => shown),
        {
          path: '/api/manifest',
          action: async ({ request }) => {
            const one = (await request.json()) as Asked
            asked.push(one)
            return answer(one)
          }
        }
      ]),
      { initialEntries: [at] }
    )
  )

const Asking = () => {
  const board = useSafeFetcher('/api/manifest')
  const [heard, setHeard] = useState<string[]>([])
  const ask = async (name: string) => {
    const answer = await board.submit({ intent: 'open-folder', name })
    setHeard((now) => [...now, `${name}: ${JSON.stringify(answer)}`])
  }
  return createElement(
    'button',
    {
      type: 'button',
      onClick: () => {
        void ask('first')
        void ask('second')
      }
    },
    ['Ask twice', ...heard].join(' | ')
  )
}

const heading = (name: RegExp) => page.getByRole('heading', { level: 1, name })
const details = () => page.getByRole('complementary', { name: 'Details' })

afterEach(() => {
  asked.length = 0
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('two things asked one after the other', () => {
  test('are each answered, in the order they were asked', async () => {
    const order: string[] = []
    await render(
      createElement(
        createRoutesStub([
          { path: '/', Component: Asking },
          {
            path: '/api/manifest',
            action: async ({ request }) => {
              const { name } = (await request.json()) as { name: string }
              order.push(name)
              await new Promise((done) => setTimeout(done, 50))
              return { said: name }
            }
          }
        ])
      )
    )

    await userEvent.click(page.getByRole('button', { name: 'Ask twice' }))

    await expect
      .element(page.getByRole('button'))
      .toHaveTextContent('Ask twice | first: {"said":"first"} | second: {"said":"second"}')
    expect(order).toEqual(['first', 'second'])
  })
})

describe('making a montage of a picked file', () => {
  const shown = boardOf({ looseFiles: [file('plane'), file('exit', AT + 60)] })
  const name = async () => {
    await userEvent.click(page.getByRole('button', { name: /plane\.MP4/ }).first())
    await userEvent.click(details().getByRole('button', { name: 'Make a montage of this…' }))
    await userEvent.fill(details().getByRole('textbox', { name: 'Name' }), 'Luc')
    await userEvent.click(details().getByRole('button', { name: 'Make montage' }))
  }

  test('opens its page once it is made, and goes on saying that it was', async () => {
    let make = () => {}
    await mount(shown, async () => {
      await new Promise<void>((done) => (make = done))
      return { groups: [montage('g1', 'Luc', [file('plane')])], looseFiles: [file('exit', AT + 60)] }
    })
    await name()
    await vi.waitFor(() => expect(asked).toMatchObject([{ intent: 'make-montage', name: 'Luc' }]))
    await expect.element(heading(/^Fresh files/)).toBeVisible()

    make()

    await expect.element(heading(/^Luc/)).toBeVisible()
    await expect.element(page.getByText('Made Luc’s montage')).toBeVisible()
  })

  test('stays where it was asked when it is refused, and says why', async () => {
    await mount(shown, () => ({ success: false, status: 422, globalErrors: ['No room left.'] }))

    await name()

    await expect.element(page.getByText('No room left.')).toBeVisible()
    await expect.element(heading(/^Fresh files/)).toBeVisible()
    await expect.element(page.getByText('Made Luc’s montage')).not.toBeInTheDocument()
  })
})

describe('a change not saved yet', () => {
  const shown = boardOf({
    groups: [{ id: 'g1', label: 'g1', day: '01.08.2026', files: [file('early'), file('later', AT + 30)] }]
  })
  const alone = `/sort/file/early?q=${encodeURIComponent(JSON.stringify({ window: 'preview' }))}`
  const turn = async () => {
    await userEvent.click(page.getByRole('button', { name: 'Turn', exact: true }))
    await userEvent.click(page.getByRole('button', { name: '↻ +90°' }))
  }
  const asks = () => page.getByRole('dialog', { name: 'Unsaved changes' })

  test('is saved before the next file opens, in the window it was opened in', async () => {
    const closed = vi.spyOn(window, 'close').mockImplementation(() => {})
    let save = () => {}
    await mount(
      shown,
      async () => {
        await new Promise<void>((done) => (save = done))
        return { groups: shown.groups }
      },
      alone
    )
    await turn()
    await userEvent.click(page.getByRole('button', { name: 'Next', exact: true }))

    await userEvent.click(asks().getByRole('button', { name: 'Save' }))

    await vi.waitFor(() => expect(asked).toMatchObject([{ intent: 'save-groups' }]))
    await expect.element(page.getByRole('heading', { name: 'early.MP4' })).toBeVisible()
    save()
    await expect.element(page.getByRole('heading', { name: 'later.MP4' })).toBeVisible()
    expect(closed).not.toHaveBeenCalled()
  })

  test('is asked about by the cross as well, which drops nothing by itself', async () => {
    await mount(shown, () => ({ groups: shown.groups }), '/sort/file/early')
    const preview = page.getByRole('dialog', { name: 'Preview' })
    await turn()

    await userEvent.click(page.getByTitle('Close (Esc)'))

    await expect.element(asks()).toBeVisible()
    await userEvent.click(asks().getByRole('button', { name: 'Discard' }))
    await expect.element(preview).not.toBeInTheDocument()
    expect(asked).toEqual([])
  })
})

describe('files the storage no longer holds', () => {
  test('leave the page as soon as the look at the storage has said so', async () => {
    const nas = { connected: true, hostname: 'https://nas.local', username: 'admin' }
    let look: ((seen: unknown) => void) | undefined
    vi.stubGlobal('fetch', async (url: string) =>
      url === '/api/nas'
        ? Response.json({ nas })
        : new Promise((told) => {
            if (url === '/api/storage-look') look = (seen) => told(Response.json(seen))
          })
    )
    await mount(
      boardOf({ nas: undefined, looseFiles: [file('here'), file('gone')] }),
      () => ({ groups: [], looseFiles: [file('here')] })
    )
    await expect.element(page.getByRole('button', { name: /gone\.MP4/ }).first()).toBeVisible()

    await expect.element(page.getByTitle(/^Connected to/)).toBeVisible()
    await vi.waitFor(() => expect(look).toBeDefined())

    look?.({ nas, changed: true })

    await expect.element(page.getByRole('button', { name: /gone\.MP4/ })).not.toBeInTheDocument()
    await expect.element(page.getByRole('button', { name: /here\.MP4/ }).first()).toBeVisible()
    expect(asked).toMatchObject([{ intent: 'look-at-board' }])
  })
})

describe('a montage with no name yet', () => {
  test('is asked for its name, and offers neither Reset nor Delete, which go by the name', async () => {
    await mount(boardOf({ groups: [montage('g1', '', [file('a')])] }), () => ({ groups: [] }), '/')
    await userEvent.click(page.getByRole('navigation', { name: 'Folders' }).getByText('No name yet'))

    await expect.element(details().getByRole('textbox', { name: 'Name' })).toBeVisible()
    await expect.element(page.getByRole('button', { name: 'Reset…' })).not.toBeInTheDocument()
    await expect.element(page.getByRole('button', { name: 'Delete montage…' })).not.toBeInTheDocument()
  })
})
