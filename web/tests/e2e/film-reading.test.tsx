import { createElement } from 'react'
import { createRoutesStub } from 'react-router'
import { afterEach, describe, expect, test, vi } from 'vitest'
import { render } from 'vitest-browser-react'
import { page, userEvent } from 'vitest/browser'
import { FilmEditor } from '../../app/components/film-editor'
import Edit from '../../app/routes/edit'
import {
  clip,
  filmOf,
  FIRST,
  item,
  LOOK,
  openFilm,
  press,
  savedIn,
  SECOND,
  serveFilm,
  sourceOf,
  wait
} from './film-answer'

afterEach(() => vi.unstubAllGlobals())

const text = (said: string) => page.getByText(said, { exact: true })
const undo = () => page.getByRole('button', { name: 'Undo' })
const open = () => render(createElement(FilmEditor, { groupId: 'g1', onClose: () => {} }))

describe('a film that cannot be opened', () => {
  test('says why, and is read again with Try again', async () => {
    let film: unknown = { ok: false, reason: 'No clip of this montage is left.' }
    serveFilm(() => film)
    await open()

    await expect.element(text('No clip of this montage is left.')).toBeVisible()
    await expect.element(text('Opening the film…')).not.toBeInTheDocument()
    film = filmOf()
    await press('Try again')

    await expect.element(clip(FIRST).first()).toBeVisible()
    await expect.element(text('No clip of this montage is left.')).not.toBeInTheDocument()
  })
})

describe('what is saved of a film', () => {
  const change = async (length: string) => {
    await userEvent.click(clip(SECOND))
    await userEvent.fill(page.getByRole('textbox', { name: 'Length' }), length)
    await userEvent.keyboard('{Enter}')
  }

  test('is written in the order it was changed, one save after the other', async () => {
    const release: Array<() => void> = []
    const posts = await openFilm({}, () => new Promise((done) => release.push(() => done({ ok: true }))))

    await change('5')
    await expect.poll(() => posts.length).toBe(1)
    await change('4')
    await wait(1000)
    expect(posts).toHaveLength(1)
    release[0]!()

    await expect.poll(() => posts.length).toBe(2)
    release[1]!()
    expect(posts.map(({ edit }) => edit.clips[1]!.end)).toEqual([5, 4])
    await expect.element(text('Saved')).toBeVisible()
  })

  test('takes the line about a save that failed away once a later save went through', async () => {
    let full = true
    await openFilm({}, () => (full ? { success: false, globalErrors: ['The disk is full.'] } : { ok: true }))

    await change('5')
    await expect.element(text('The disk is full.')).toBeVisible()
    await expect.element(text('Not saved')).toBeVisible()
    full = false
    await change('4')

    await expect.element(text('Saved')).toBeVisible()
    await expect.element(text('The disk is full.')).not.toBeInTheDocument()
  })

  test('stays saved when the render that comes after it is refused, and the reason is shown', async () => {
    const posts = await openFilm({}, (_url, init) =>
      String(init?.body).includes('"render"')
        ? { success: false, globalErrors: ['Another film is being rendered.'] }
        : { ok: true }
    )

    await change('5')
    await press('Render…')
    await userEvent.click(page.getByRole('button', { name: /^Render the film/ }))

    await expect.element(text('Another film is being rendered.')).toBeVisible()
    await expect.element(text('Saved')).toBeVisible()
    expect(posts.at(-1)).toMatchObject({ intent: 'render' })
    expect(posts.at(-1)!.edit.clips[1]).toMatchObject({ end: 5 })
  })

  test('is the same film when nothing was changed: no save, and nothing to undo', async () => {
    const posts = await openFilm({ edit: { texts: [{ ...LOOK, id: 'text-1', text: 'Alpha', at: 1 }] } })
    await userEvent.click(item('text', 'text-1'), { force: true })

    await press('Pop')
    await press('Bold')
    await press('#ffffff')
    await wait(1000)

    await expect.element(undo()).toBeDisabled()
    expect(savedIn(posts)).toBeUndefined()
  })
})

describe('the small copies of a film', () => {
  const small = `/proxies/${FIRST}`
  const played = () =>
    [...document.querySelectorAll<HTMLVideoElement>('.film-stage video')].map((one) => one.dataset.src)

  test('are played once they are made, also when the film was opened before and nothing else was awaited', async () => {
    let made = false
    serveFilm(() =>
      filmOf({
        sources: [
          sourceOf(FIRST, made ? { small: true, play: small } : { small: false }),
          sourceOf(SECOND, { small: true })
        ]
      })
    )
    await open()
    await expect.element(clip(FIRST).first()).toBeVisible()
    expect(played()).toContain(`/api/file/o/${FIRST}`)
    made = true

    await expect.poll(played, { timeout: 6000 }).toContain(`/api/file${small}`)
  })

  test('are waited for as long as it takes to read the film again', async () => {
    let reads = 0
    serveFilm(async () => {
      reads += 1
      if (reads === 1) return filmOf({ waiting: [{ key: 'k1', name: FIRST }] })
      await wait(2800)
      return filmOf({ sources: [sourceOf(FIRST, { play: small }), sourceOf(SECOND)] })
    })
    await open()
    await expect.element(clip(FIRST).first()).toBeVisible()

    await expect.poll(played, { timeout: 9000 }).toContain(`/api/file${small}`)
    expect(reads).toBe(2)
  })
})

describe('a clip added to the montage while its film is open', () => {
  const ADDED = 'A clip was added to this montage — refresh the library to see it.'
  let says: (stamp: string) => void

  const watch = async () => {
    let members = ['a', 'b']
    let stream: { onmessage: ((message: { data: string }) => void) | null } | null = null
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
    says = (stamp) => stream?.onmessage?.({ data: JSON.stringify({ kind: 'board', stamp }) })
    serveFilm((url) =>
      url.includes('/api/edit-clips') ? { ok: true, members, clips: [] } : filmOf({ members })
    )
    await open()
    await expect.element(clip(FIRST).first()).toBeVisible()
    return (now: string[]) => {
      members = now
    }
  }

  test('is said, and no longer once the library has been read again', async () => {
    const put = await watch()
    says('1')
    await wait(200)
    await expect.element(text(ADDED)).not.toBeInTheDocument()

    put(['a', 'b', 'c'])
    says('2')
    await expect.element(text(ADDED)).toBeVisible()
    await press('Refresh the library')

    await expect.element(text(ADDED)).not.toBeInTheDocument()
    put(['a', 'b', 'c', 'd'])
    says('3')
    await expect.element(text(ADDED)).toBeVisible()
  })

  test('stays dismissed when the board changes for another reason', async () => {
    const put = await watch()
    put(['a', 'b', 'c'])
    says('1')
    await expect.element(text(ADDED)).toBeVisible()
    await press('Dismiss')
    await expect.element(text(ADDED)).not.toBeInTheDocument()

    says('2')
    await wait(300)

    await expect.element(text(ADDED)).not.toBeInTheDocument()
  })
})

describe('leaving the film editor', () => {
  test('goes back one page with a double click on Close', async () => {
    serveFilm(() => filmOf())
    const slow = async () => {
      await wait(400)
      return null
    }
    const Stub = createRoutesStub([
      { path: '/first', Component: () => <p>The first page</p>, loader: slow },
      { path: '/second', Component: () => <p>The second page</p>, loader: slow },
      {
        path: '/edit/:groupId',
        Component: Edit,
        loader: () => ({ groupId: 'g1', day: '06.09.2026', back: '/first' })
      }
    ])
    await render(
      createElement(Stub, { initialEntries: ['/first', '/second', '/edit/g1'], initialIndex: 2 })
    )
    await expect.element(clip(FIRST).first()).toBeVisible()

    await userEvent.dblClick(page.getByRole('button', { name: 'Close', exact: true }))

    await expect.element(page.getByText('The second page')).toBeVisible()
    await wait(600)
    await expect.element(page.getByText('The second page')).toBeVisible()
  })
})
