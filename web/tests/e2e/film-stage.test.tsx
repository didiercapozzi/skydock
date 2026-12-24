import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { page, userEvent } from 'vitest/browser'
import { setTimelineHeight, TIMELINE_HEIGHT } from '../../app/hooks/useTimelineHeight'
import { clip, FIRST, openFilm, press, SECOND, sourceOf } from './film-answer'

const ready = vi.spyOn(HTMLMediaElement.prototype, 'readyState', 'get')

beforeEach(() => {
  ready.mockReturnValue(4)
})
afterEach(() => {
  ready.mockReset()
  setTimelineHeight(TIMELINE_HEIGHT.start)
  vi.unstubAllGlobals()
})

const stage = () => document.querySelector<HTMLElement>('.film-stage')!
const decks = () => [...document.querySelectorAll<HTMLVideoElement>('.film-stage video')]
const inFront = () => decks().find((one) => !one.classList.contains('invisible'))
const clock = (said: string) => page.getByText(said, { exact: true })
const playheadAt = async (seconds: number) => {
  page.getByRole('slider', { name: 'Timeline ruler' }).element().focus()
  for (let i = 0; i < Math.floor(seconds); i++) await userEvent.keyboard('{Shift>}{ArrowRight}{/Shift}')
  const tenths = Math.round((seconds % 1) * 10)
  for (let i = 0; i < tenths; i++) await userEvent.keyboard('{ArrowRight}')
}

describe('the stage of the film editor', () => {
  test('is upright from the start for a film whose first clip is upright', async () => {
    await openFilm({ sources: [sourceOf(FIRST, { upright: true }), sourceOf(SECOND)] })

    expect(stage().style.aspectRatio).toBe('9 / 16')
    await press('Next clip')
    expect(stage().style.aspectRatio).toBe('9 / 16')
  })

  test('is upright for a film that starts with an upright photo', async () => {
    const photo = 'luc_favre_20260906_085900.jpg'
    const taken = [
      vi.spyOn(Image.prototype, 'decode').mockResolvedValue(undefined),
      vi.spyOn(HTMLImageElement.prototype, 'naturalWidth', 'get').mockReturnValue(1080),
      vi.spyOn(HTMLImageElement.prototype, 'naturalHeight', 'get').mockReturnValue(1920)
    ]
    await openFilm({
      sources: [sourceOf(photo, { still: true, sound: false }), sourceOf(FIRST)],
      edit: {
        clips: [
          { id: 'clip-1', name: photo, start: 0, end: 5, sound: false },
          { id: 'clip-2', name: FIRST, start: 0, end: 5, sound: false }
        ]
      }
    })

    await expect.poll(() => stage().style.aspectRatio).toBe('9 / 16')
    for (const one of taken) one.mockRestore()
  })

  test('shows the film as it now is when the clip under the playhead is taken away', async () => {
    await openFilm()
    await expect.poll(() => inFront()?.dataset.src).toBe(`/api/file/o/${FIRST}`)

    await userEvent.click(clip(FIRST).first())
    await press('Delete')

    await expect.poll(() => inFront()?.dataset.src).toBe(`/api/file/o/${SECOND}`)
    await expect.element(clock('0:00.0 / 0:06.0')).toBeVisible()
  })

  test('shows the new first picture when the start of the clip under the playhead is trimmed', async () => {
    await openFilm()
    const start = document.querySelector<HTMLElement>('[aria-label="Trim the start"]')!
    await expect.poll(() => inFront()?.currentTime).toBe(0)

    await userEvent.dragAndDrop(start, start, {
      sourcePosition: { x: 4, y: 5 },
      targetPosition: { x: 134, y: 5 }
    })

    await expect.poll(() => inFront()?.currentTime).toBeGreaterThan(1)
  })

  test('keeps the playhead and the clock inside a film that gets shorter', async () => {
    await openFilm()
    await userEvent.keyboard('{End}')
    await expect.element(clock('0:16.0 / 0:16.0')).toBeVisible()

    await userEvent.click(clip(SECOND))
    await press('Delete')

    await expect.element(clock('0:10.0 / 0:10.0')).toBeVisible()
    await expect
      .element(page.getByRole('slider', { name: 'Timeline ruler' }))
      .toHaveAttribute('aria-valuenow', '10')
  })

  test('keeps the picture of a framed clip as large as itself when the timeline is made taller', async () => {
    await openFilm({
      edit: {
        clips: [
          { id: 'clip-1', name: FIRST, start: 0, end: 10, sound: false, frame: { x: 0.25, y: 0.25, width: 0.5, height: 0.5 } }
        ]
      }
    })
    const share = () => parseFloat(inFront()!.style.width) / stage().clientWidth
    await expect.poll(share).toBeGreaterThan(1.9)
    const [before, wide] = [share(), stage().clientWidth]

    const bar = page.getByRole('separator', { name: 'Height of the timeline' })
    bar.element().focus()
    for (let i = 0; i < 6; i++) await userEvent.keyboard('{ArrowUp}')
    await expect.poll(() => stage().clientWidth).toBeLessThan(wide - 50)

    await expect.poll(share).toBeCloseTo(before, 1)
  })
})

describe('a 360 clip on the stage', () => {
  const reframe = { keys: [{ at: 0, yaw: 0, pitch: 0, roll: 0, fov: 90 }] }
  const pictures = () =>
    [...document.querySelectorAll<HTMLElement>('.film-stage canvas')].map(
      (one) => one.closest<HTMLElement>('[style*="opacity"]')?.style.opacity
    )

  test('fades in and out like any other clip', async () => {
    await openFilm({
      edit: {
        clips: [{ id: 'clip-1', name: FIRST, start: 0, end: 10, sound: false, reframe, fadeIn: 2 }]
      }
    })
    await expect.poll(pictures).toEqual(['0'])

    await playheadAt(1)
    await expect.poll(pictures).toEqual(['0.5'])
    await playheadAt(2)
    await expect.poll(pictures).toEqual(['1'])
  })

  test('follows the part that is followed in it', async () => {
    const reds = document.createElement('canvas')
    Object.assign(reds, { width: 256, height: 128 })
    const paint = reds.getContext('2d')!
    const repaint = setInterval(() => {
      paint.fillStyle = 'rgb(255,0,0)'
      paint.fillRect(0, 0, 128, 128)
      paint.fillStyle = 'rgb(0,0,255)'
      paint.fillRect(128, 0, 128, 128)
    }, 30)
    const aimed = (yaw: number) => ({ yaw, pitch: 0, roll: 0, fov: 60 })
    await openFilm({
      edit: {
        clips: [
          {
            id: 'clip-1',
            name: FIRST,
            start: 0,
            end: 10,
            sound: false,
            reframe: { keys: [{ at: 0, ...aimed(90) }] },
            follow: { start: 0, end: 10, keys: [{ at: 0, yaw: -90, pitch: 0, size: 20 }] }
          }
        ]
      }
    })
    await expect.poll(() => document.querySelector('.film-stage canvas')).not.toBeNull()
    const canvas = document.querySelector<HTMLCanvasElement>('.film-stage canvas')!
    const video = decks().find((one) => one.dataset.src?.endsWith(FIRST))!
    video.srcObject = reds.captureStream(30)
    await video.play()

    const centre = () => {
      const copy = document.createElement('canvas')
      Object.assign(copy, { width: canvas.width, height: canvas.height })
      const draw = copy.getContext('2d')!
      draw.drawImage(canvas, 0, 0)
      const [r, , b] = draw.getImageData(canvas.width >> 1, canvas.height >> 1, 1, 1).data
      return r! > b! ? 'red' : b! > r! ? 'blue' : 'black'
    }
    await expect.poll(centre).toBe('red')
    clearInterval(repaint)
  })

  test('comes in over the clip before it in a crossfade, looked at and not as the whole sphere', async () => {
    await openFilm({
      edit: {
        clips: [
          { id: 'clip-1', name: FIRST, start: 0, end: 5, sound: false, reframe },
          { id: 'clip-2', name: SECOND, start: 0, end: 5, sound: false, reframe, fade: 2 }
        ]
      }
    })

    await playheadAt(4)

    await expect.poll(() => pictures().sort()).toEqual(['0.5', '1'])
    expect(decks().every((one) => one.classList.contains('invisible'))).toBe(true)
  })
})
