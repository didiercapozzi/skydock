import { createElement, createRef, StrictMode } from 'react'
import { describe, expect, test } from 'vitest'
import { render } from 'vitest-browser-react'
import { ReframeView } from '../../app/components/reframe-view'

const sphereVideo = async () => {
  const source = document.createElement('canvas')
  source.width = 256
  source.height = 128
  const paint = source.getContext('2d')!
  paint.fillStyle = 'rgb(255,0,0)'
  paint.fillRect(0, 0, 128, 128)
  paint.fillStyle = 'rgb(0,0,255)'
  paint.fillRect(128, 0, 128, 128)
  const video = document.createElement('video')
  video.muted = true
  video.srcObject = source.captureStream(30)
  await video.play()
  const keep = setInterval(() => paint.fillRect(128, 0, 128, 128), 30)
  return { video, stop: () => clearInterval(keep) }
}

const centre = async (canvas: HTMLCanvasElement) => {
  const copy = document.createElement('canvas')
  copy.width = canvas.width
  copy.height = canvas.height
  const draw = copy.getContext('2d')!
  draw.drawImage(canvas, 0, 0)
  const [r, , b] = draw.getImageData(canvas.width >> 1, canvas.height >> 1, 1, 1).data
  return r! > b! ? 'red' : 'blue'
}

describe('the 360 view', () => {
  test('shows the part of the sphere the camera looks at', async () => {
    const { video, stop } = await sphereVideo()
    const ref = createRef<HTMLVideoElement>()
    ;(ref as { current: HTMLVideoElement }).current = video
    const look = (yaw: number) => ({ yaw, pitch: 0, roll: 0, fov: 60 })
    const view = await render(
      createElement(ReframeView, {
        video: ref,
        look: look(-90),
        aspect: 16 / 9,
        className: 'h-40 w-72'
      })
    )
    const canvas = document.querySelector('canvas')!

    await expect.poll(() => centre(canvas)).toBe('red')
    await view.rerender(
      createElement(ReframeView, { video: ref, look: look(90), aspect: 16 / 9, className: 'h-40 w-72' })
    )
    await expect.poll(() => centre(canvas)).toBe('blue')
    stop()
  })

  test('turns when the picture is dragged, and zooms with the wheel', async () => {
    const { video, stop } = await sphereVideo()
    const ref = createRef<HTMLVideoElement>()
    ;(ref as { current: HTMLVideoElement }).current = video
    const looks: Array<[number, number]> = []
    const zooms: number[] = []
    await render(
      createElement(ReframeView, {
        video: ref,
        look: { yaw: 0, pitch: 0, roll: 0, fov: 90 },
        aspect: 16 / 9,
        onLook: (yaw: number, pitch: number) => looks.push([yaw, pitch]),
        onZoom: (fov: number) => zooms.push(fov),
        className: 'h-40 w-72'
      })
    )
    const canvas = document.querySelector('canvas')!
    const box = canvas.getBoundingClientRect()
    const at = (dx: number) => ({
      bubbles: true,
      pointerId: 1,
      clientX: box.left + box.width / 2 + dx,
      clientY: box.top + box.height / 2
    })
    canvas.dispatchEvent(new PointerEvent('pointerdown', at(0)))
    canvas.dispatchEvent(new PointerEvent('pointermove', at(30)))
    canvas.dispatchEvent(new WheelEvent('wheel', { deltaY: 100, cancelable: true }))

    expect(looks.at(-1)![0]).toBeLessThan(0)
    expect(zooms.at(-1)).toBeGreaterThan(90)
    stop()
  })

  test('keeps drawing when React starts its effects twice', async () => {
    const { video, stop } = await sphereVideo()
    const ref = createRef<HTMLVideoElement>()
    ;(ref as { current: HTMLVideoElement }).current = video
    await render(
      createElement(
        StrictMode,
        null,
        createElement(ReframeView, {
          video: ref,
          look: { yaw: -90, pitch: 0, roll: 0, fov: 60 },
          aspect: 16 / 9,
          className: 'h-40 w-72'
        })
      )
    )
    const canvas = document.querySelector('canvas')!

    await expect.poll(() => centre(canvas)).toBe('red')
    stop()
  })

  test('follows the camera it is asked for at each frame, not the one it was given', async () => {
    const { video, stop } = await sphereVideo()
    const ref = createRef<HTMLVideoElement>()
    ;(ref as { current: HTMLVideoElement }).current = video
    await render(
      createElement(ReframeView, {
        video: ref,
        look: { yaw: 90, pitch: 0, roll: 0, fov: 60 },
        lookAt: () => ({ yaw: -90, pitch: 0, roll: 0, fov: 60 }),
        aspect: 16 / 9,
        className: 'h-40 w-72'
      })
    )
    const canvas = document.querySelector('canvas')!

    await expect.poll(() => centre(canvas)).toBe('red')
    stop()
  })
})
