import { createElement } from 'react'
import { hydrateRoot } from 'react-dom/client'
import { renderToString } from 'react-dom/server'
import { createRoutesStub } from 'react-router'
import { afterEach, describe, expect, test, vi } from 'vitest'
import { render } from 'vitest-browser-react'
import { page, userEvent } from 'vitest/browser'
import { PreviewDrawer } from '../../app/components/preview-drawer'
import type { ManifestFile } from '@skydock/scripts'
import { speak } from '../../app/i18n'
import { boardOf, boardRoute } from './board-route'

const AT = Math.floor(new Date(2026, 7, 1, 10, 0, 0).getTime() / 1000)
const FULL_HD = { videoWidth: 1920, videoHeight: 1080 }
const SPHERE = { videoWidth: 4096, videoHeight: 2048 }

const clip = (id: string, more: Partial<ManifestFile> = {}): ManifestFile => ({
  id,
  path: `/o/${id}.MP4`,
  filename: `${id}.MP4`,
  size: 1000,
  mtime: AT,
  ...more
})

const sent: Record<string, unknown>[] = []
let answer = () => ({}) as unknown

const dialog = () => document.querySelector('[data-preview-drawer]')!

const open = async (files: ManifestFile[]) => {
  sent.length = 0
  const board = boardOf({ groups: [{ id: 'g1', label: 'g1', day: '01.08.2026', files }] })
  const Stub = createRoutesStub([
    boardRoute(() => board),
    {
      path: '/api/manifest',
      action: async ({ request }) => {
        sent.push(await request.json())
        return answer()
      }
    }
  ])
  await render(createElement(Stub, { initialEntries: [`/sort/file/${files[0]!.id}`] }))
  await expect.poll(dialog).not.toBeNull()
}

const player = () => document.querySelector('video')!
const said = () => dialog().textContent
const press = (name: string) =>
  userEvent.click(page.elementLocator(dialog()).getByRole('button', { name, exact: true }))

const loaded = ({ videoWidth, videoHeight }: typeof FULL_HD = FULL_HD, duration = 60) => {
  const video = player()
  let at = 0
  video.addEventListener('error', (e) => e.stopImmediatePropagation(), true)
  Object.defineProperties(video, {
    videoWidth: { configurable: true, value: videoWidth },
    videoHeight: { configurable: true, value: videoHeight },
    duration: { configurable: true, value: duration },
    currentTime: { configurable: true, get: () => at, set: (to: number) => (at = to) }
  })
  video.dispatchEvent(new Event('loadedmetadata'))
}

const playsTo = (seconds: number) => {
  player().currentTime = seconds
  player().dispatchEvent(new Event('timeupdate'))
}

const drag = (el: Element, by: number, moves = 3) => {
  const { left, width, top, height } = el.getBoundingClientRect()
  const at = (dx: number) => ({
    bubbles: true,
    pointerId: 1,
    clientX: left + width / 2 + dx,
    clientY: top + height / 2
  })
  el.dispatchEvent(new PointerEvent('pointerdown', at(0)))
  for (let move = 1; move <= moves; move++)
    el.dispatchEvent(new PointerEvent('pointermove', at((by * move) / moves)))
  return () => el.dispatchEvent(new PointerEvent('pointerup', at(by)))
}

const mark = () => document.querySelector<HTMLElement>('[data-moment=exit]')!

afterEach(() => {
  answer = () => ({})
  speak('en')
  vi.unstubAllGlobals()
})

describe('stepping to another clip in the preview', () => {
  test('starts it at its own moment and not playing, though the last one was playing when the full screen was left', async () => {
    await open([clip('early'), clip('later', { cropStart: 12 })])
    loaded()
    const play = vi.spyOn(player(), 'play').mockResolvedValue()
    Object.defineProperty(player(), 'paused', { configurable: true, value: false })
    playsTo(4)
    await userEvent.keyboard('f')
    await expect.poll(() => player().hasAttribute('controls')).toBe(true)
    await userEvent.keyboard('f')
    await expect.poll(() => player().hasAttribute('controls')).toBe(false)

    await press('Next')
    await expect.poll(() => player().getAttribute('src')).toBe('/api/file/o/later.MP4')
    loaded()

    expect(player().currentTime).toBe(12)
    expect(play).not.toHaveBeenCalled()
  })

  test('does not show it as the 360 one before it, while its own picture is not there yet', async () => {
    await open([clip('sphere'), clip('later')])
    loaded(SPHERE)
    await expect.element(page.getByRole('button', { name: '360° view' })).toBeVisible()

    await press('Next')

    await expect.poll(said).toContain('later.MP4')
    await expect.element(page.getByRole('button', { name: '360° view' })).not.toBeInTheDocument()
  })

  test('ends the follow that goes on over the one that is left', async () => {
    let left: AbortSignal | null | undefined
    vi.stubGlobal('fetch', (url: string, init?: RequestInit) => {
      if (!url.startsWith('/api/follow')) return Promise.resolve(Response.json({ track: null }))
      left = init?.signal
      return new Promise(() => {})
    })
    await open([clip('sphere'), clip('later')])
    loaded(SPHERE)
    await press('Follow a part')
    drag(document.querySelector('canvas')!, 60)()
    await expect.element(page.getByRole('button', { name: 'Stop following' })).toBeVisible()

    await press('Next')
    await expect.poll(said).toContain('later.MP4')
    loaded(SPHERE)

    await expect.element(page.getByRole('button', { name: 'Follow a part' })).toBeVisible()
    await expect.element(page.getByRole('button', { name: 'Stop following' })).not.toBeInTheDocument()
    expect(left?.aborted).toBe(true)
  })
})

describe('the ends of a trim', () => {
  test('cannot be set until the length of the clip is known', async () => {
    await open([clip('a')])
    const bar = dialog().querySelector('[data-crop-bar]')!
    const reached = () => {
      const { left, width, top, height } = bar.getBoundingClientRect()
      return bar.contains(document.elementFromPoint(left + width / 2, top + height / 2))
    }
    const start = page.getByRole('button', { name: 'Start here' })
    await expect.element(start).toBeDisabled()
    expect(reached()).toBe(false)

    loaded()

    await expect.element(start).toBeEnabled()
    expect(reached()).toBe(true)
  })

  test('a start set after the end takes that end off', async () => {
    await open([clip('a', { cropStart: 5, cropEnd: 20 })])
    loaded()
    playsTo(25)
    await expect.poll(said).toContain('0:25 /')

    await press('Start here')

    await expect.poll(said).toContain('Start 0:25')
    await expect.poll(said).toContain('End 1:00')
  })

  test('an end set before the start takes that start off', async () => {
    await open([clip('a', { cropStart: 15, cropEnd: 20 })])
    loaded()
    playsTo(10)
    await expect.poll(said).toContain('0:10 /')

    await press('End here')

    await expect.poll(said).toContain('Start 0:00')
    await expect.poll(said).toContain('End 0:10')
  })
})

describe('a mark that is moved in the preview', () => {
  test('is saved once, when it is let go, and stays where it was dragged until the answer', async () => {
    let answered = () => {}
    answer = () => new Promise((resolve) => (answered = () => resolve({})))
    await open([clip('a', { moments: { exit: 10, canopy: 40 } })])
    loaded()
    await expect.poll(() => Number.parseFloat(mark().style.left)).toBeCloseTo(15, 0)
    const bar = mark().parentElement!.getBoundingClientRect()

    const letGo = drag(mark(), bar.width / 4)
    await expect.poll(() => Number.parseFloat(mark().style.left)).toBeGreaterThan(35)
    expect(sent).toEqual([])
    letGo()

    await vi.waitFor(() => expect(sent).toHaveLength(1))
    expect(sent[0]).toMatchObject({ intent: 'set-moment', fileIds: ['a'], moment: { which: 'exit' } })
    expect(Number.parseFloat(mark().style.left)).toBeGreaterThan(35)
    answered()
  })
})

describe('the question before leaving a clip', () => {
  test('has buttons that space presses, without playing the clip behind it', async () => {
    await open([clip('a')])
    loaded()
    const play = vi.spyOn(player(), 'play').mockResolvedValue()
    await press('Turn')
    await press('↻ +90°')
    await userEvent.keyboard('{Escape}')
    await expect.element(page.getByRole('dialog', { name: 'Unsaved changes' })).toBeVisible()

    page.getByRole('button', { name: 'Discard' }).element().focus()
    await userEvent.keyboard(' ')

    await expect.element(page.getByRole('dialog', { name: 'Preview' })).not.toBeInTheDocument()
    expect(play).not.toHaveBeenCalled()
  })
})

describe('a photo in a window of its own', () => {
  test('has its own shape though it was there before the app was', async () => {
    const box = document.createElement('div')
    document.body.append(box)
    const drawer = createElement(PreviewDrawer, {
      files: [{ ...clip('a'), path: '/o/a.JPG', filename: 'a.JPG' }],
      index: 0,
      cropStart: null,
      cropEnd: null,
      onCropChange: () => {},
      onFrameChange: () => {},
      rotation: 0,
      onRotate: () => {},
      currentTime: 0,
      duration: 0,
      onSeek: () => {},
      onDurationChange: () => {},
      onApply: () => {},
      onClose: () => {},
      onPrevious: () => {},
      onNext: () => {}
    })
    box.innerHTML = renderToString(drawer)
    Object.defineProperties(box.querySelector('img')!, {
      complete: { value: true },
      naturalWidth: { value: 900 },
      naturalHeight: { value: 1600 }
    })

    const app = hydrateRoot(box, drawer)

    await expect
      .poll(() => box.querySelector('img')!.parentElement!.style.aspectRatio)
      .toBe('900 / 1600')
    app.unmount()
    box.remove()
  })
})

describe('Reset in the preview', () => {
  test('marks None as the shape again', async () => {
    await open([clip('a')])
    loaded()
    await press('Frame')
    await press('1:1')
    await expect
      .element(page.getByRole('button', { name: '1:1' }))
      .toHaveAttribute('aria-pressed', 'true')

    await press('Reset trim, frame and turn')

    await expect
      .element(page.getByRole('button', { name: 'None' }))
      .toHaveAttribute('aria-pressed', 'true')
  })
})

describe('what is said of a clip', () => {
  const key = { at: 0, yaw: 20, pitch: 0, roll: 0, fov: 90 }

  test('a clip with nothing but a 360 camera does not go out as shot', async () => {
    await open([clip('a', { reframe: { keys: [key] } })])

    await press('Info')

    await expect.element(page.getByText(/Camera snapshots kept\./)).toBeVisible()
    await expect.element(page.getByText(/goes out as shot/)).not.toBeInTheDocument()
  })

  test('a clip changed since it was processed is changed, as in the lists', async () => {
    const source = { id: 'a', size: 1000, mtime: AT }
    await open([
      clip('a', { cropStart: 5, processed: { path: '/p/a.mp4', size: 900, at: 1, source } })
    ])

    await expect
      .element(page.getByRole('dialog', { name: 'Preview' }).getByText('changed', { exact: true }))
      .toBeVisible()
  })

  test('the marks and the state are named in the language of the app', async () => {
    speak('fr')
    await open([clip('a', { moments: { exit: 10, landing: 40 } })])
    loaded()

    await expect.element(page.getByRole('button', { name: /^sortie/ })).toBeVisible()
    await expect.element(page.getByRole('button', { name: /^sol/ })).toBeVisible()
    await expect.poll(() => mark()?.textContent).toBe('sortie')
  })
})

describe('a clip that is on the storage', () => {
  const frame = { x: 0.25, y: 0.25, width: 0.5, height: 0.5 }
  const source = { id: 'a', size: 1000, mtime: AT, frame }
  const onStorage = clip('a', {
    frame,
    moments: { exit: 10 },
    foundMoments: { exit: 12 },
    processed: { path: '/p/a.mp4', size: 900, at: 1, source },
    uploaded: { remotePath: '/r/a.mp4', md5: '', size: 900, localPath: '/p/a.mp4', at: 1 }
  })

  test('shows its frame and its marks, and none of them can be moved', async () => {
    await open([onStorage])
    loaded()
    const kept = page.getByLabelText('Part of the picture to keep')
    await expect.element(kept).toBeInTheDocument()
    const was = kept.element().getAttribute('style')

    drag(kept.element(), 60)()

    await new Promise((resolve) => setTimeout(resolve, 100))
    expect(kept.element().getAttribute('style')).toBe(was)
    await expect
      .element(page.getByRole('button', { name: 'Back to the measured marks' }))
      .not.toBeInTheDocument()
  })

  test('can be looked around in when it is a 360 one, but takes no snapshot', async () => {
    const whole = { ...source, frame: undefined }
    await open([
      { ...onStorage, frame: undefined, processed: { path: '/p/a.mp4', size: 900, at: 1, source: whole } }
    ])
    loaded(SPHERE)
    await expect.element(page.getByRole('button', { name: '360° view' })).toBeVisible()
    await expect.element(page.getByRole('button', { name: 'Play / Pause' })).toBeVisible()

    await userEvent.keyboard('s')

    await expect
      .element(page.getByRole('button', { name: 'Add a snapshot' }))
      .not.toBeInTheDocument()
    expect(sent).toEqual([])
  })
})
