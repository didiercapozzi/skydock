import * as fs from 'node:fs'
import * as path from 'node:path'
import type { Page } from 'playwright'
import { expect, test } from 'vitest'
import { lengthenFootage, sees, sleep, useDesk, waitFor, windowDescribe } from './window-helpers'
import { dialogNamed, place } from '../steps'

const PICKER = 'Where should SkyDock work from now on?'
const FIRST_PICKER = 'Where should SkyDock keep its work?'
const QUESTION = 'SkyDock is working'
const UNREACHABLE = 'SkyDock cannot open its work folder'
const STOPPED = 'SkyDock stopped by itself'

const listing = (folder: string) =>
  fs
    .readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && !entry.parentPath.endsWith('.thumbs'))
    .map((entry) => {
      const file = path.join(entry.parentPath, entry.name)
      return `${file} ${fs.statSync(file).size}`
    })
    .sort()

const settled = async (folder: string) => {
  let last = listing(folder)
  await waitFor('the folder to stop changing', async () => {
    await sleep(1500)
    const now = listing(folder)
    const same = now.join('\n') === last.join('\n')
    last = now
    return same
  })
  return last
}

windowDescribe('another work folder, and nothing cut off unasked', () => {
  const desk = useDesk('work-folder')
  const other = () => path.join(desk.root, 'Other')

  const openWorkFolder = async (page: Page) => {
    await desk.click(page, page.getByRole('button', { name: 'Settings' }))
    await desk.click(page, page.getByRole('button', { name: /Work folder…/ }))
    await dialogNamed(page, 'Work folder').waitFor()
  }
  const closeWork = (page: Page) =>
    desk.click(page, dialogNamed(page, 'Work folder').getByRole('button', { name: 'Close' }))
  const windowButton = (page: Page, name: string) =>
    page
      .locator('span:has(> button[aria-label="Minimise"])')
      .getByRole('button', { name, exact: true })

  test('works from another folder chosen under Settings, leaves the folder behind as it was, and can go back to it', async () => {
    fs.mkdirSync(other())
    await desk.launch({ state: 'sorted' })
    const behind = desk.world.output
    const page = await desk.board()
    await place(page, /Sion/).waitFor({ timeout: 60_000 })
    const before = await settled(behind)

    await openWorkFolder(page)
    await waitFor('the dialog to say where the work is', async () =>
      (await dialogNamed(page, 'Work folder').innerText()).includes(behind)
    )
    await desk.click(page, page.getByRole('button', { name: 'Choose another folder…' }))
    await desk.chooseFolder(PICKER, other())

    await page.getByText('Nothing left to sort').first().waitFor({ timeout: 60_000 })
    await waitFor('the folder remembered', () => desk.settings().outputDir === other())
    expect(listing(behind)).toEqual(before)
    desk.shot('another-folder')

    await openWorkFolder(page)
    await desk.click(page, page.getByRole('button', { name: 'Choose another folder…' }))
    await desk.chooseFolder(PICKER, behind)
    await place(page, /Sion/).waitFor({ timeout: 60_000 })
    await waitFor('the first folder remembered again', () => desk.settings().outputDir === behind)
    desk.silent()
  })

  test('asks before another folder, or the close button, cuts off processing writing into this one', async () => {
    await desk.quit()
    await desk.launch({ state: 'sorted', prepare: (world) => lengthenFootage(world) })
    const page = await desk.board()
    await desk.click(page, place(page, /Sion/))
    await desk.click(page, page.getByRole('button', { name: /Process 3 files/ }))
    const busy = () =>
      page.evaluate(
        async () =>
          ((await (await fetch('/api/busy')).json()) as { running: string | null }).running
      )
    await waitFor('processing to be under way', busy)

    await openWorkFolder(page)
    await sees(dialogNamed(page, 'Work folder'), /choosing another folder now stops it/)
    await desk.click(page, page.getByRole('button', { name: 'Choose another folder…' }))
    await desk.answer(QUESTION, 'first')
    expect(await busy()).toBeTruthy()
    desk.shot('folder-asked-while-processing')
    await closeWork(page)

    await desk.click(page, windowButton(page, 'Close'))
    await desk.answer(QUESTION, 'first')
    await sleep(1500)
    expect(desk.running).toBe(true)
    expect(await busy()).toBeTruthy()
    desk.shot('kept-on-working')
    desk.silent()

    await desk.click(page, windowButton(page, 'Close'))
    await desk.answer(QUESTION, 'second')
    await waitFor('SkyDock to be gone', () => !desk.running, 60)
    const copies = path.join(desk.world.output, 'processed', 'Sion')
    const made = fs.existsSync(copies)
      ? fs.readdirSync(copies).filter((f) => f.endsWith('.mp4'))
      : []
    expect(made.length).toBeLessThan(3)
  })
})

windowDescribe('a work folder that is out of reach', () => {
  const desk = useDesk('work-folder-gone')

  test('says so when it opens, and works in another folder chosen instead', async () => {
    const other = path.join(desk.root, 'Other')
    fs.mkdirSync(other)
    const disk = path.join(desk.root, 'disk')
    fs.writeFileSync(disk, '')
    await desk.launch({ settings: { outputDir: path.join(disk, 'SkyDock') }, asksFirst: true })
    await desk.dialog(UNREACHABLE)
    desk.shot('unreachable')
    await desk.answer(UNREACHABLE, 'second')

    await desk.connect()
    const page = await desk.welcome()
    await desk.click(page, page.locator('#start'))
    await desk.chooseFolder(FIRST_PICKER, other)
    await desk.click(page, page.locator('#open'))
    const board = await desk.board()
    await board.getByText('Nothing left to sort').first().waitFor({ timeout: 60_000 })
    await waitFor('the folder remembered', () => desk.settings().outputDir === other)
    desk.silent()
  })
})

windowDescribe('what works behind the window stopping by itself', () => {
  const desk = useDesk('stopped')

  test('is said, and the board opens again with everything on it when asked', async () => {
    await desk.launch({ state: 'sorted' })
    const page = await desk.board()
    await place(page, /Sion/).waitFor({ timeout: 60_000 })
    const before = page.url()

    desk.killServer()
    await desk.dialog(STOPPED)
    desk.shot('stopped')
    await desk.answer(STOPPED, 'first')

    await waitFor('the board at its new address', () => page.url() !== before)
    await desk.click(page, place(page, /Sion/))
    await sees(page.locator('body'), /3 files/)
    desk.shot('open-again')
  })
})
