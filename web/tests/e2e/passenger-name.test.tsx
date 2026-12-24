import { createElement } from 'react'
import { createRoutesStub } from 'react-router'
import { describe, expect, test, vi } from 'vitest'
import { render } from 'vitest-browser-react'
import { page, userEvent } from 'vitest/browser'

import { PassengerName } from '../../app/components/montage-card'
import type { ManifestGroup } from '../../app/components/types'
import { boardOf, boardRoute } from './board-route'


const group = (passenger?: { firstname: string; lastname: string }): ManifestGroup => ({
  id: 'g1',
  label: 'jump',
  day: '08.08.2026',
  montageJump: true,
  passenger,
  files: []
})

const renderName = async (
  passenger?: { firstname: string; lastname: string },
  passengers: { firstname: string; lastname: string }[] = []
) => {
  const onSave = vi.fn()
  await render(createElement(PassengerName, { group: group(passenger), passengers, onSave }))
  return { onSave }
}

describe('naming a montage', () => {
  test('saves nothing when focus leaves it', async () => {
    const { onSave } = await renderName({ firstname: 'Luc', lastname: 'Favre' })

    await userEvent.fill(page.getByLabelText('Name'), 'Luc Fa')
    await userEvent.click(document.body)

    expect(onSave).not.toHaveBeenCalled()
  })

  test('Save saves it', async () => {
    const { onSave } = await renderName()

    await userEvent.fill(page.getByLabelText('Name'), 'Luc Favre')
    await userEvent.click(page.getByRole('button', { name: 'Save' }))

    expect(onSave).toHaveBeenCalledWith('Luc', 'Favre')
  })

  test('Escape puts the name back as it was', async () => {
    const { onSave } = await renderName({ firstname: 'Luc', lastname: 'Favre' })

    await userEvent.fill(page.getByLabelText('Name'), 'Someone else')
    await userEvent.keyboard('{Escape}')

    await expect.element(page.getByLabelText('Name')).toHaveValue('Luc Favre')
    expect(onSave).not.toHaveBeenCalled()
  })

  test('an emptied name saves nothing', async () => {
    const { onSave } = await renderName({ firstname: 'Luc', lastname: 'Favre' })

    await userEvent.clear(page.getByLabelText('Name'))
    await userEvent.keyboard('{Enter}')

    expect(onSave).not.toHaveBeenCalled()
  })

  test('says so before a name joins another montage, and joins it as that one is spelled', async () => {
    const { onSave } = await renderName({ firstname: 'Luc', lastname: 'Favre' }, [
      { firstname: 'Chloé', lastname: 'Perret' }
    ])

    await userEvent.fill(page.getByLabelText('Name'), 'chloé perret')
    await expect.element(page.getByText('Joins Chloé Perret’s montage')).toBeVisible()
    await userEvent.keyboard('{Enter}')

    expect(onSave).toHaveBeenCalledWith('Chloé', 'Perret')
  })

  test('Enter saves without waiting to be clicked away from', async () => {
    const { onSave } = await renderName()

    await userEvent.fill(page.getByLabelText('Name'), 'Luc Favre')
    await userEvent.keyboard('{Enter}')

    expect(onSave).toHaveBeenCalledWith('Luc', 'Favre')
  })

  test('takes a single word as a whole name', async () => {
    const { onSave } = await renderName()

    await userEvent.fill(page.getByLabelText('Name'), 'Boogie')
    await userEvent.keyboard('{Enter}')

    expect(onSave).toHaveBeenCalledWith('Boogie', '')
  })

  test('a name already recorded comes back whole', async () => {
    await renderName({ firstname: 'Chloé', lastname: 'Perret' })

    await expect.element(page.getByLabelText('Name')).toHaveValue('Chloé Perret')
  })
})

describe('the panel a montage is named on', () => {
  const montage = (more: Partial<ManifestGroup> = {}): ManifestGroup => ({
    id: 'g1',
    label: 'jump',
    day: '08.08.2026',
    montageJump: true,
    files: [
      { path: '/o/GX01.MP4', size: 1, mtime: 1, filename: 'GX01.MP4', id: 'v1' },
      { path: '/o/GX02.MP4', size: 1, mtime: 2, filename: 'GX02.MP4', id: 'v2' }
    ],
    ...more
  })
  const luc = { firstname: 'Luc', lastname: 'Favre' }
  const processed = (group: ManifestGroup): ManifestGroup => ({
    ...group,
    files: group.files.map((file) => ({
      ...file,
      processed: { path: `/p/${file.id}.mp4`, size: 1, at: 1, source: { id: file.id, size: 1, mtime: file.mtime } }
    }))
  })

  const panel = () => page.getByRole('complementary', { name: 'Details' })
  const menu = () => page.getByRole('navigation', { name: 'Folders' })
  const title = (name: string) => page.getByRole('heading', { name, level: 1 })

  const openPanel = async (group: ManifestGroup, answered: () => unknown = () => null) => {
    const saved: unknown[] = []
    const board = boardOf({
      groups: [group],
      outputs: Object.fromEntries(
        group.files.flatMap((file) =>
          file.processed ? [[file.id, { exists: true, size: 1, stale: false }]] : []
        )
      )
    })
    const Stub = createRoutesStub([
      boardRoute(() => board),
      {
        path: '/api/manifest',
        action: async ({ request }) => {
          const asked = await request.json()
          saved.push(asked)
          return answered() ?? { ...board, groups: asked.groups.map((g: object) => ({ ...group, ...g, files: group.files })) }
        }
      }
    ])
    await render(createElement(Stub, { initialEntries: ['/'] }))
    await userEvent.click(menu().getByRole('link', { name: group.passenger ? /Luc Favre/ : /No name yet/ }))
    return saved
  }

  test('shows a strip of pictures of the clips, so there is something to name it from', async () => {
    await openPanel(montage())

    await expect
      .poll(() => panel().element().querySelectorAll('[data-picture] img').length)
      .toBeGreaterThan(0)
  })

  test('leaves the pictures out once it is named, since its name says what it is', async () => {
    await openPanel(montage({ passenger: luc }))

    await expect.element(panel().getByRole('heading', { name: 'Luc Favre' })).toBeInTheDocument()
    expect(panel().element().querySelectorAll('[data-picture] img')).toHaveLength(0)
  })

  test('asks for the name while there is not one', async () => {
    await openPanel(montage())

    await expect.element(panel().getByLabelText('Name')).toHaveValue('')
  })

  test('keeps the name there to be changed, saves the new one and opens its page', async () => {
    const saved = await openPanel(montage({ passenger: luc }))

    await userEvent.click(panel().getByRole('button', { name: 'Change the name' }))
    await expect.element(panel().getByLabelText('Name')).toHaveValue('Luc Favre')
    await userEvent.fill(panel().getByLabelText('Name'), 'Luc Favrod')
    await userEvent.keyboard('{Enter}')

    await expect.element(title('Luc Favrod')).toBeVisible()
    await expect.element(menu().getByRole('link', { name: /Luc Favrod/ })).toBeVisible()
    expect(saved).toMatchObject([
      { intent: 'save-groups', groups: [{ id: 'g1', passenger: { firstname: 'Luc', lastname: 'Favrod' } }] }
    ])
  })

  test('can have only its capitals corrected', async () => {
    const saved = await openPanel(montage({ passenger: luc }))

    await userEvent.click(panel().getByRole('button', { name: 'Change the name' }))
    await userEvent.fill(panel().getByLabelText('Name'), 'Luc FAVRE')
    await expect.element(panel().getByText(/^Joins/)).not.toBeInTheDocument()
    await userEvent.keyboard('{Enter}')

    await expect
      .poll(() => saved)
      .toMatchObject([{ groups: [{ id: 'g1', passenger: { firstname: 'Luc', lastname: 'FAVRE' } }] }])
  })

  test('is back under the name it had when the new one is refused, saying why', async () => {
    const why = 'There is already a montage folder called Luc Favrod — choose another name.'
    await openPanel(montage({ passenger: luc }), () => ({
      success: false,
      status: 422,
      globalErrors: [why]
    }))

    await userEvent.click(panel().getByRole('button', { name: 'Change the name' }))
    await userEvent.fill(panel().getByLabelText('Name'), 'Luc Favrod')
    await userEvent.keyboard('{Enter}')

    await expect.element(page.getByText(why)).toBeVisible()
    await expect.element(title('Luc Favre')).toBeVisible()
    await expect.element(page.getByText('GX01.MP4').first()).toBeVisible()
  })

  test('says what changing a processed name costs', async () => {
    await openPanel(processed(montage({ passenger: luc })))

    await userEvent.click(panel().getByRole('button', { name: 'Change the name' }))

    await expect.element(panel().getByText(/processing it again/i)).toBeVisible()
  })

  test('says more when it has already been uploaded', async () => {
    await openPanel(montage({ passenger: luc, uploaded: { at: 1 } }))

    await userEvent.click(panel().getByRole('button', { name: 'Change the name' }))

    await expect
      .element(panel().getByText(/stays on the storage under the old name/i))
      .toBeVisible()
  })
})
