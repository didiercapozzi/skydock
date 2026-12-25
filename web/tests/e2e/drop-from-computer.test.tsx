import { createElement } from 'react'
import { createRoutesStub } from 'react-router'
import { afterEach, describe, expect, test, vi } from 'vitest'
import { render } from 'vitest-browser-react'
import { page, userEvent } from 'vitest/browser'

import {
  droppedFiles,
  droppedIn,
  fromComputer,
  importFiles,
  pathOf,
  whatIsComing
} from '../../app/helpers/import'
import { boardRoute } from './board-route'

const AT = Math.floor(new Date(2026, 7, 1, 10, 0, 0).getTime() / 1000)

const board = {
  groups: [],
  looseFiles: [
    {
      id: 'one',
      path: '/o/original_files/2026-08-01/GX01.MP4',
      filename: 'GX01.MP4',
      size: 1,
      mtime: AT,
      destination: 'Yverdon'
    }
  ],
  destinations: [{ name: 'Yverdon', path: '/SkyDock/Yverdon' }],
  outputs: {},
  proxies: {},
  montages: {},
  remote: null,
  storage: null,
  hasManifest: true,
  processing: null,
  nas: { connected: false, hostname: null, backupFolder: null }
}

const asked: string[] = []
const began: string[] = []
const realFetch = globalThis.fetch

const machineTakes = () =>
  vi.stubGlobal('fetch', async (url: string | URL, init?: RequestInit) => {
    const said = String(url)
    if (!said.includes('/api/import')) return await realFetch(url, init)
    if (said.includes('begin=1')) began.push(String(init?.body))
    if (said.includes('begin=1') || said.includes('end=1'))
      return new Response(JSON.stringify({ ok: true }), {
        headers: { 'Content-Type': 'application/json' }
      })
    if (said.includes('asks=1'))
      return new Response(JSON.stringify({ ok: true, go: true, stopped: false }), {
        headers: { 'Content-Type': 'application/json' }
      })
    asked.push(said)
    return new Response(JSON.stringify({ ok: true, outcome: 'added', filename: 'from-phone.mp4' }), {
      headers: { 'Content-Type': 'application/json' }
    })
  })

const machineTakesItsTime = () => {
  let letGo: (() => void) | null = null
  const finish = () => letGo?.()
  vi.stubGlobal('fetch', async (url: string | URL, init?: RequestInit) => {
    const said = String(url)
    if (!said.includes('/api/import')) return await realFetch(url, init)
    if (said.includes('begin=1')) began.push(String(init?.body))
    if (said.includes('begin=1') || said.includes('end=1'))
      return new Response(JSON.stringify({ ok: true }), {
        headers: { 'Content-Type': 'application/json' }
      })
    if (said.includes('asks=1'))
      return new Response(JSON.stringify({ ok: true, go: true, stopped: false }), {
        headers: { 'Content-Type': 'application/json' }
      })
    asked.push(said)
    await new Promise<void>((resolve) => {
      letGo = resolve
    })
    return new Response(JSON.stringify({ ok: true, outcome: 'added', filename: 'a.mp4' }), {
      headers: { 'Content-Type': 'application/json' }
    })
  })
  return finish
}

afterEach(() => {
  vi.stubGlobal('fetch', realFetch)
  vi.stubGlobal('skydock', undefined)
  asked.length = 0
  began.length = 0
})

const windowSays = (where: string) => vi.stubGlobal('skydock', { pathOf: () => where })

const openYverdon = async () => {
  const Stub = createRoutesStub([
    boardRoute(() => board),
    { path: '/api/manifest', action: async () => ({ ok: true }) }
  ])
  await render(createElement(Stub, { initialEntries: ['/'] }))
  await userEvent.click(page.getByRole('link', { name: /Yverdon/ }).first())
  await expect.element(page.getByRole('region', { name: /Yverdon/ })).toBeInTheDocument()
}

const carryingAClip = () => {
  const carried = new DataTransfer()
  carried.items.add(new File(['0'], 'from-phone.mp4', { type: 'video/mp4' }))
  return carried
}

const letGoOn = (where: Element, carrying = carryingAClip) => {
  const carried = carrying()
  where.dispatchEvent(
    new DragEvent('dragover', { dataTransfer: carried, bubbles: true, cancelable: true })
  )
  const dropped = new DragEvent('drop', {
    dataTransfer: carried,
    bubbles: true,
    cancelable: true
  })
  where.dispatchEvent(dropped)
  return dropped
}

describe('a clip dragged in from the computer', () => {
  test('is added to the place it is let go on', async () => {
    machineTakes()
    await openYverdon()

    letGoOn(page.getByRole('region', { name: /Yverdon/ }).element())

    await expect.poll(() => asked).toHaveLength(1)
    expect(asked[0]).toContain('target=dest%3AYverdon')
    expect(asked[0]).toContain('filename=from-phone.mp4')
  })

  test('is taken by its address when the window says where it is', async () => {
    machineTakes()
    windowSays('/home/capo/Videos/from phone.mp4')
    await openYverdon()

    letGoOn(page.getByRole('region', { name: /Yverdon/ }).element())

    await expect.poll(() => asked).toHaveLength(1)
    expect(asked[0]).toContain('target=dest%3AYverdon')
    expect(asked[0]).toContain('path=%2Fhome%2Fcapo%2FVideos%2Ffrom+phone.mp4')
  })

  test('is taken without a word on where it could have been let go', async () => {
    machineTakes()
    await openYverdon()
    const shown: string[] = []
    const watch = new MutationObserver(() => shown.push(document.body.textContent ?? ''))
    watch.observe(document.body, { subtree: true, childList: true, characterData: true })

    letGoOn(page.getByRole('region', { name: /Yverdon/ }).element())
    await expect.poll(() => asked).toHaveLength(1)
    letGoOn(page.getByRole('link', { name: /Yverdon/ }).first().element())
    await expect.poll(() => asked).toHaveLength(2)

    watch.disconnect()
    expect(shown.filter((text) => text.includes('Drop a clip on'))).toEqual([])
  })

  test('is kept, and not opened over the board, where nothing takes it', async () => {
    machineTakes()
    await openYverdon()

    const dropped = letGoOn(page.getByRole('complementary').element())

    expect(dropped.defaultPrevented).toBe(true)
    await expect
      .element(page.getByText(/Drop a clip on a destination, a montage or a jump/))
      .toBeInTheDocument()
    expect(asked).toEqual([])
  })

  test('is kept even when nothing about the drag says it is a file', async () => {
    machineTakes()
    await openYverdon()

    const words = () => {
      const carried = new DataTransfer()
      carried.setData('text/plain', 'not a clip at all')
      return carried
    }
    const dropped = letGoOn(page.getByRole('complementary').element(), words)

    expect(dropped.defaultPrevented).toBe(true)
    expect(asked).toEqual([])
  })
})

describe('a drag the board has to recognise as files', () => {
  const saying = (types: string[]) =>
    fromComputer({ dataTransfer: { types } } as unknown as Parameters<typeof fromComputer>[0])

  test('says so when the drag lists files', () => {
    expect(saying(['Files'])).toBe(true)
  })

  test('says nothing of a drag that carries only words', () => {
    expect(saying(['text/plain'])).toBe(false)
  })
})

describe('the address of a dropped file', () => {
  const clip = new File(['0'], 'from-phone.mp4', { type: 'video/mp4' })

  test('is what the window says, when there is a window to ask', () => {
    windowSays('/home/capo/Videos/from phone.mp4')
    expect(pathOf(clip)).toBe('/home/capo/Videos/from phone.mp4')
  })

  test('is nothing in a browser, where the bytes are all there is', () => {
    expect(pathOf(clip)).toBeNull()
  })
})

describe('the files a drop hands over', () => {
  const clip = new File(['0'], 'from-phone.mp4', { type: 'video/mp4' })
  const handing = (files: File[], items: { kind: string; getAsFile: () => File | null }[]) =>
    droppedFiles({ dataTransfer: { files, items } } as unknown as Parameters<
      typeof droppedFiles
    >[0])

  test('are the ones it lists, when it lists any', () => {
    expect(handing([clip], [])).toEqual([clip])
  })

  test('are asked of the items when the list is empty', () => {
    expect(handing([], [{ kind: 'file', getAsFile: () => clip }])).toEqual([clip])
  })

  test('are none when the drag holds no file at all', () => {
    expect(handing([], [{ kind: 'string', getAsFile: () => null }])).toEqual([])
  })
})

describe('a folder dragged in from the computer', () => {
  const asDirectory = (name: string) => ({ isDirectory: true, isFile: false, name })

  const lettingGoOf = (
    items: { kind: string; getAsFile: () => File | null; webkitGetAsEntry?: () => unknown }[]
  ) =>
    droppedIn({ dataTransfer: { files: [], items } } as unknown as Parameters<typeof droppedIn>[0])

  test('is handed over by its address, for the server to look inside', () => {
    windowSays('/media/card')
    expect(
      lettingGoOf([
        { kind: 'file', getAsFile: () => new File([], 'card'), webkitGetAsEntry: () => asDirectory('card') }
      ])
    ).toEqual([{ folderAt: '/media/card' }])
  })

  test('is kept as the engine gave it in a browser, which has no address to give', () => {
    const entry = asDirectory('card')
    expect(
      lettingGoOf([
        { kind: 'file', getAsFile: () => new File([], 'card'), webkitGetAsEntry: () => entry }
      ])
    ).toEqual([{ folder: entry }])
  })

  test('comes to the videos and photos inside it, each named and sized', async () => {
    vi.stubGlobal('fetch', async (url: string | URL) =>
      String(url).includes('/api/dropped')
        ? new Response(
            JSON.stringify({
              files: [
                { path: '/media/card/DCIM/GX010001.MP4', name: 'GX010001.MP4', size: 12 },
                { path: '/media/card/DCIM/GX010002.MP4', name: 'GX010002.MP4', size: 34 }
              ]
            }),
            { headers: { 'Content-Type': 'application/json' } }
          )
        : new Response('{}', { headers: { 'Content-Type': 'application/json' } })
    )

    expect(await whatIsComing([{ folderAt: '/media/card' }])).toEqual([
      { what: '/media/card/DCIM/GX010001.MP4', name: 'GX010001.MP4', size: 12 },
      { what: '/media/card/DCIM/GX010002.MP4', name: 'GX010002.MP4', size: 34 }
    ])
  })
})

describe('an Insta360 film that the camera wrote as two files, one for each lens', () => {
  const FIRST = 'VID_20260801_103000_00_001.insv'
  const SECOND = 'VID_20260801_103000_10_001.insv'

  const carryingBothLenses = () => {
    const carried = new DataTransfer()
    carried.items.add(new File(['second'], SECOND))
    carried.items.add(new File(['one'], FIRST))
    return carried
  }

  test('comes as one film, under the name of the first, in whatever order they were picked', async () => {
    const [film, ...rest] = await whatIsComing([
      new File(['second'], SECOND),
      new File(['one'], FIRST),
      new File(['alone'], 'VID_20260801_110000_00_002.insv')
    ])

    expect(film).toMatchObject({ name: FIRST, size: 9, secondLens: { name: SECOND } })
    expect(rest.map(({ name, secondLens }) => ({ name, secondLens }))).toEqual([
      { name: 'VID_20260801_110000_00_002.insv', secondLens: undefined }
    ])
  })

  test('is sent once, with where the second lens begins', async () => {
    machineTakes()
    await openYverdon()

    letGoOn(page.getByRole('region', { name: /Yverdon/ }).element(), carryingBothLenses)

    await expect.poll(() => asked.length).toBe(1)
    const sent = new URL(asked[0] ?? '', 'http://localhost').searchParams
    expect(sent.get('filename')).toBe(FIRST)
    expect(sent.get('secondLensAt')).toBe('3')
    expect(sent.get('size')).toBe('9')
  })
})

describe('while a drop is being copied in', () => {
  const carryingTwoClips = () => {
    const carried = new DataTransfer()
    carried.items.add(new File(['0'], 'GX010001.MP4', { type: 'video/mp4' }))
    carried.items.add(new File(['0'], 'GX010002.MP4', { type: 'video/mp4' }))
    return carried
  }

  test('the server is told what is coming, and where it is going, before the first file is sent', async () => {
    const finish = machineTakesItsTime()
    await openYverdon()

    letGoOn(page.getByRole('region', { name: /Yverdon/ }).element(), carryingTwoClips)

    await expect.poll(() => began.length).toBe(1)
    const said = JSON.parse(began[0] ?? '{}')
    expect(said.where).toBe('Yverdon')
    expect(said.files.map((file: { name: string }) => file.name)).toEqual([
      'GX010001.MP4',
      'GX010002.MP4'
    ])
    await expect.poll(() => asked).toHaveLength(1)
    finish()
    await expect.poll(() => asked).toHaveLength(2)
  })
})

describe('while one large file is being copied in', () => {
  let stream: { onmessage: ((message: { data: string }) => void) | null; close: () => void } | null

  const theStreamOpens = () => {
    stream = null
    vi.stubGlobal(
      'EventSource',
      class {
        onmessage: ((message: { data: string }) => void) | null = null
        close = vi.fn()
        constructor() {
          stream = this
        }
      }
    )
  }

  const serverSays = (event: unknown) => stream?.onmessage?.({ data: JSON.stringify(event) })

  const dropBegins = (names: string[]) =>
    serverSays({
      kind: 'job',
      id: 'drop',
      type: 'import',
      label: 'Yverdon',
      stage: 'working',
      done: 0,
      total: names.length,
      rows: names.map((name, at) => ({ key: `drop-${at}`, name, size: 2048, at: 'later' }))
    })
  const rowSays = (key: string, row: object) =>
    serverSays({
      kind: 'job',
      id: 'drop',
      type: 'import',
      label: 'Yverdon',
      stage: 'working',
      done: 0,
      total: 1,
      row: { key, at: 'now', ...row }
    })

  const carryingThreeClips = () => {
    const carried = new DataTransfer()
    for (const n of [1, 2, 3])
      carried.items.add(new File(['x'.repeat(2048)], `GX01000${n}.MP4`, { type: 'video/mp4' }))
    return carried
  }

  const carryingOneLongClip = () => {
    const carried = new DataTransfer()
    carried.items.add(new File(['x'.repeat(2048)], 'GX010001.MP4', { type: 'video/mp4' }))
    return carried
  }

  test('the bar follows the file, not only the count of files', async () => {
    theStreamOpens()
    const finish = machineTakesItsTime()
    await openYverdon()

    letGoOn(page.getByRole('region', { name: /Yverdon/ }).element(), carryingOneLongClip)

    await expect.poll(() => asked[0]).toContain('key=drop-0')
    dropBegins(['GX010001.MP4'])
    const panel = page.getByRole('complementary', { name: /Adding Yverdon/ })
    await expect.element(panel).toBeInTheDocument()
    await expect.poll(() => asked[0]).toContain('size=2048')

    rowSays('drop-0', { part: 0.5 })
    await expect.poll(() => panel.element().textContent).toContain('50%')

    rowSays('drop-0', { part: 0.9 })
    await expect.poll(() => panel.element().textContent).toContain('90%')

    finish()
  })

  test('the file being copied has a bar of its own, whatever else is coming', async () => {
    theStreamOpens()
    const finish = machineTakesItsTime()
    await openYverdon()

    letGoOn(page.getByRole('region', { name: /Yverdon/ }).element(), carryingThreeClips)

    dropBegins(['GX010001.MP4', 'GX010002.MP4', 'GX010003.MP4'])
    const panel = page.getByRole('complementary', { name: /Adding Yverdon/ })
    await expect.element(panel).toBeInTheDocument()

    rowSays('drop-0', { part: 0 })
    const its = page.getByRole('progressbar', { name: 'Copying GX010001.MP4' })
    await expect.element(its).toHaveAttribute('aria-valuenow', '0')

    rowSays('drop-0', { part: 0.75 })

    await expect.element(its).toHaveAttribute('aria-valuenow', '75')
    expect(page.getByRole('progressbar', { name: /^Copying/ }).elements()).toHaveLength(1)

    finish()
  })

  test('the bar stays full while what landed is being read', async () => {
    theStreamOpens()
    const finish = machineTakesItsTime()
    await openYverdon()

    letGoOn(page.getByRole('region', { name: /Yverdon/ }).element(), carryingOneLongClip)

    dropBegins(['GX010001.MP4'])
    const panel = page.getByRole('complementary', { name: /Adding Yverdon/ })
    await expect.element(panel).toBeInTheDocument()
    rowSays('drop-0', { part: 0.5 })
    await expect.poll(() => panel.element().textContent).toContain('50%')

    rowSays('drop-0', { part: 1, phase: 'reading' })

    await expect.poll(() => panel.element().textContent).toContain('reading it…')
    await expect.poll(() => panel.element().textContent).not.toContain('50%')
    finish()
  })

  test('an answer about some other copy is left out', async () => {
    theStreamOpens()
    const finish = machineTakesItsTime()
    await openYverdon()

    letGoOn(page.getByRole('region', { name: /Yverdon/ }).element(), carryingOneLongClip)

    dropBegins(['GX010001.MP4'])
    const panel = page.getByRole('complementary', { name: /Adding Yverdon/ })
    await expect.element(panel).toBeInTheDocument()

    rowSays('drop-7', { part: 0.5 })
    await expect.poll(() => panel.element().textContent).not.toContain('50%')

    finish()
  })
})

describe('a file this machine cannot read where it is', () => {
  test('is handed over by its bytes instead, in whatever language the machine says so', async () => {
    const handed: { by: string; body: unknown }[] = []
    vi.stubGlobal('fetch', async (url: string | URL, init?: RequestInit) => {
      const about = new URL(String(url), 'http://localhost').searchParams
      if (about.has('begin') || about.has('end')) return Response.json({ ok: true })
      if (about.has('asks')) return Response.json({ ok: true, go: true, stopped: false })
      const at = about.get('path')
      handed.push({ by: at ?? about.get('filename') ?? '', body: init?.body })
      return at
        ? Response.json(
            {
              ok: false,
              outOfReach: true,
              error: 'from-phone.mp4 n’est pas un fichier que cette machine peut lire.'
            },
            { status: 422 }
          )
        : Response.json({ ok: true, outcome: 'added', filename: 'from-phone.mp4' })
    })
    const clip = new File(['0'], 'from-phone.mp4', { type: 'video/mp4' })
    const at = '/run/user/1000/doc/from-phone.mp4'

    const tally = await importFiles(
      [{ what: at, name: clip.name, size: clip.size, file: clip }],
      'sort',
      'Fresh files'
    )

    expect(tally).toMatchObject({ added: ['from-phone.mp4'], failed: [] })
    expect(handed.filter(({ by }) => by.endsWith(clip.name))).toEqual([
      { by: at, body: undefined },
      { by: 'from-phone.mp4', body: clip }
    ])
  })
})
