import { createElement } from 'react'
import { expect, vi } from 'vitest'
import { render } from 'vitest-browser-react'
import { page, userEvent } from 'vitest/browser'
import { FilmEditor } from '../../app/components/film-editor'

const FIRST = 'luc_favre_20260906_090000.mp4'
const SECOND = 'luc_favre_20260906_090300.mp4'

const LOOK = {
  seconds: 3,
  effect: 'pop',
  font: 'bold',
  x: 0.5,
  y: 0.5,
  size: 0.09,
  colour: '#ffffff'
}

type Edit = { clips: Array<Record<string, unknown>>; [track: string]: unknown }
type Post = { url: string; intent?: string; edit: Edit }
type Answer = (url: string, init?: RequestInit) => unknown

const sourceOf = (name: string, more: Record<string, unknown> = {}) => ({
  name,
  path: `/o/${name}`,
  play: `/o/${name}`,
  seconds: 10,
  sound: true,
  marks: [],
  ...more
})

const filmOf = ({ edit = {}, ...more }: { edit?: Record<string, unknown>; [field: string]: unknown } = {}) => ({
  ok: true,
  title: 'Luc Favre',
  saved: true,
  rendering: false,
  film: null,
  music: [],
  members: ['a', 'b'],
  sources: [sourceOf(FIRST), sourceOf(SECOND)],
  ...more,
  edit: {
    version: 1,
    clips: [
      { id: 'clip-1', name: FIRST, start: 0, end: 10, sound: false },
      { id: 'clip-2', name: SECOND, start: 0, end: 6, sound: false }
    ],
    music: [],
    texts: [],
    underSound: 0.15,
    ...edit
  }
})

const serveFilm = (film: Answer, posted: Answer = () => ({ ok: true })) => {
  const posts: Post[] = []
  vi.stubGlobal('fetch', async (asked: string | URL, init?: RequestInit) => {
    const url = String(asked)
    if (init?.method !== 'POST') return Response.json(await film(url, init))
    if (typeof init.body === 'string') posts.push({ url, ...JSON.parse(init.body) })
    return Response.json(await posted(url, init))
  })
  return posts
}

const clip = (name: string) =>
  page.getByTitle(`${name} · double-click to choose the part`, { exact: true })

const openFilm = async (film: Parameters<typeof filmOf>[0] = {}, posted?: Answer) => {
  const posts = serveFilm(() => filmOf(film), posted)
  await render(createElement(FilmEditor, { groupId: 'g1', onClose: () => {} }))
  await expect.element(clip(FIRST).first()).toBeVisible()
  return posts
}

const item = (kind: string, id: string) =>
  page.elementLocator(document.querySelector(`[data-item="${kind}:${id}"]`)!)

const press = (name: string) => userEvent.click(page.getByRole('button', { name, exact: true }))

const withShift = async (act: () => Promise<unknown>) => {
  await userEvent.keyboard('{Shift>}')
  await act()
  await userEvent.keyboard('{/Shift}')
}

const savedIn = (posts: Post[]) => posts.filter((one) => one.intent === 'save').at(-1)?.edit

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

export { clip, filmOf, FIRST, item, LOOK, openFilm, press, savedIn, SECOND, serveFilm, sourceOf, wait, withShift }
