import { afterEach, describe, expect, test, vi } from 'vitest'
import { page, userEvent } from 'vitest/browser'
import { setFilmKeys } from '../../app/hooks/useFilmKeys'
import { DEFAULT_KEYS } from '../../app/helpers/filmKeys'
import {
  clip,
  FIRST,
  item,
  LOOK,
  openFilm,
  press,
  savedIn,
  SECOND,
  sourceOf,
  withShift
} from './film-answer'

afterEach(() => {
  setFilmKeys(DEFAULT_KEYS)
  vi.unstubAllGlobals()
})

const pick = (id: string) => userEvent.click(item('text', id), { force: true })
const undo = () => page.getByRole('button', { name: 'Undo' })
const text = (said: string) => page.getByText(said, { exact: true })

const four = ['Alpha', 'Beta', 'Gamma', 'Delta'].map((said, index) => ({
  ...LOOK,
  id: `text-${index + 1}`,
  text: said,
  at: index * 3.5,
  group: index < 2 ? 'group-1' : 'group-2'
}))

const alone = [{ ...LOOK, id: 'text-1', text: 'Alpha', at: 1 }]

describe('picking on the timeline with Shift', () => {
  test('picks the first item too, and lets go of an item that was picked', async () => {
    await openFilm({ edit: { texts: alone } })
    const picked = page.getByRole('textbox', { name: 'Text', exact: true })

    await withShift(() => pick('text-1'))
    await expect.element(picked).toBeVisible()
    await withShift(() => pick('text-1'))
    await expect.element(picked).not.toBeInTheDocument()

    await userEvent.click(clip(SECOND))
    await withShift(() => pick('text-1'))
    await expect.element(page.getByRole('heading', { name: '2 items picked' })).toBeVisible()
    await withShift(() => pick('text-1'))
    await expect.element(page.getByRole('heading', { name: SECOND })).toBeVisible()
  })

  test('changes the look of every text of the groups that are picked', async () => {
    const posts = await openFilm({ edit: { texts: four } })
    await pick('text-1')
    await withShift(() => pick('text-3'))
    await expect.element(page.getByRole('heading', { name: '2 items picked' })).toBeVisible()

    await press('#7fd3ff')

    await expect
      .poll(() => (savedIn(posts)?.texts as Array<{ colour: string }>)?.map((one) => one.colour))
      .toEqual(['#7fd3ff', '#7fd3ff', '#7fd3ff', '#7fd3ff'])
  })

  test('rings the camera sound of every clip that is picked', async () => {
    await openFilm()
    const sounds = () =>
      page
        .getByRole('button', { name: 'Hear this clip' })
        .elements()
        .map((one) => one.parentElement!.classList.contains('border-accent'))

    await userEvent.click(clip(FIRST).first())
    await withShift(() => userEvent.click(clip(SECOND)))

    await expect.poll(sounds).toEqual([true, true])
  })

  test('hears the picked clips that have a sound, and hears them no more', async () => {
    const posts = await openFilm({ sources: [sourceOf(FIRST, { sound: false }), sourceOf(SECOND)] })
    await userEvent.click(clip(FIRST).first())
    await withShift(() => userEvent.click(clip(SECOND)))
    const heard = page.getByRole('checkbox', { name: 'Hear these clips' })

    await userEvent.click(heard)
    await expect.element(heard).toBeChecked()
    await userEvent.click(heard)

    await expect.element(heard).not.toBeChecked()
    await expect.poll(() => savedIn(posts)?.clips.map((one) => one.sound)).toEqual([false, false])
  })
})

describe('the boxes of the Inspector', () => {
  const length = () => page.getByRole('textbox', { name: 'Length', exact: true })

  test('keep the time when they are left empty, and take a comma for the tenths', async () => {
    await openFilm()
    await userEvent.click(clip(SECOND))

    await userEvent.clear(length())
    await userEvent.keyboard('{Enter}')
    await expect.element(text('0:00.0 / 0:16.0')).toBeVisible()
    await expect.element(undo()).toBeDisabled()

    await userEvent.fill(length(), '3,5')
    await userEvent.keyboard('{Enter}')
    await expect.element(text('0:00.0 / 0:13.5')).toBeVisible()
  })

  test('change nothing when only the word above a choice is clicked', async () => {
    await openFilm({ edit: { texts: alone } })
    await pick('text-1')
    const inspector = page.getByRole('complementary', { name: 'Inspector' })

    for (const word of ['Effect', 'Font', 'Colour'])
      await userEvent.click(inspector.getByText(word, { exact: true }))

    await expect.element(undo()).toBeDisabled()
    await expect.element(page.getByRole('button', { name: 'Pop', exact: true })).toHaveAttribute('aria-pressed', 'true')
  })
})

describe('bringing in music and pictures', () => {
  test('says what became of the music beside the music, and not under the pictures', async () => {
    await openFilm({}, (url) => (url.includes('/api/music') ? { ok: false, error: 'song.txt is no music.' } : { ok: true }))
    await press('Music')
    await userEvent.upload(
      page.getByLabelText('Bring in music…'),
      new File(['x'], 'song.mp3', { type: 'audio/mpeg' })
    )
    await expect.element(text('song.txt is no music.')).toBeVisible()

    await press('Images')
    await expect.element(text('song.txt is no music.')).not.toBeInTheDocument()
    await press('Music')
    await expect.element(text('song.txt is no music.')).toBeVisible()
  })
})

describe('the question about a key that another tool has', () => {
  test('goes away with Reset to defaults', async () => {
    await openFilm()
    await userEvent.keyboard('?')
    await press('Edit shortcuts')
    await press('Add a key to Cut')
    await userEvent.keyboard('x')
    await press('Add a key to Snap')
    await userEvent.keyboard('x')
    await expect.element(text('X is used by Cut. Use it for Snap instead?')).toBeVisible()

    await press('Reset to defaults')

    await expect.element(page.getByText('Use it for Snap instead?', { exact: false })).not.toBeInTheDocument()
    await expect.element(page.getByRole('button', { name: 'C, change the key of Cut' })).toBeVisible()
  })
})
