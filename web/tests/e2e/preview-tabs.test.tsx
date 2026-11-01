import type { FrameCrop, Rotation } from '@skydock/scripts'
import { createElement, useState } from 'react'
import { describe, expect, test, vi } from 'vitest'
import { render } from 'vitest-browser-react'
import { page, userEvent } from 'vitest/browser'
import { PreviewDrawer } from '../../app/components/preview-drawer'


const GB = 1024 ** 3
const CLIP = { path: '/o/GX01.MP4', size: GB, mtime: 1, filename: 'GX01.MP4', id: 'v1' }
const PHOTO = { path: '/o/G001.JPG', size: 1000, mtime: 1, filename: 'G001.JPG', id: 'p1' }

const Drawer = ({ file, cropEnd = null }: { file: typeof CLIP; cropEnd?: number | null }) => {
  const [frame, setFrame] = useState<FrameCrop | null>(null)
  const [rotation, setRotation] = useState<Rotation>(0)
  return createElement(PreviewDrawer, {
    files: [file],
    index: 0,
    frame,
    onFrameChange: setFrame,
    rotation,
    onRotate: setRotation,
    onClose: () => {},
    onPrevious: () => {},
    onNext: () => {},
    cropStart: null,
    cropEnd,
    zoom: 1,
    currentTime: 0,
    duration: 100,
    onSeek: () => {},
    onCropChange: () => {},
    onApply: () => {},
    onZoomChange: () => {},
    onDurationChange: () => {},
    onVideoRef: () => {}
  })
}

const tab = (name: string) => page.getByRole('button', { name, exact: true })

describe('the preview’s tabs', () => {
  test('a clip opens on its cut, and each tab shows only its own part', async () => {
    await render(createElement(Drawer, { file: CLIP }))

    await expect.element(page.getByRole('heading', { name: 'Trim' })).toBeVisible()
    await expect.element(page.getByRole('heading', { name: 'Frame' })).not.toBeInTheDocument()

    await userEvent.click(tab('Frame'))
    await expect.element(page.getByRole('group', { name: 'Frame' })).toBeVisible()
    await expect.element(page.getByRole('heading', { name: 'Trim' })).not.toBeInTheDocument()

    await userEvent.click(tab('Turn'))
    await expect.element(page.getByRole('group', { name: 'Turn' })).toBeVisible()

    await userEvent.click(tab('Info'))
    await expect.element(page.getByText('Size now')).toBeVisible()
  })

  test('a photo has no cut or frame to offer, and opens on its turn', async () => {
    await render(createElement(Drawer, { file: PHOTO }))

    await expect.element(tab('Cut')).not.toBeInTheDocument()
    await expect.element(tab('Frame')).not.toBeInTheDocument()
    await expect.element(page.getByRole('group', { name: 'Turn' })).toBeVisible()
  })

  test('the cut says what the file will weigh once trimmed', async () => {
    await render(createElement(Drawer, { file: CLIP, cropEnd: 50 }))

    await expect.element(page.getByText('Size after')).toBeVisible()
    await expect.element(page.getByText(/1\.0 GB → ~512 MB/).first()).toBeVisible()
  })
})

describe('a flat 360 video in the preview', () => {
  test('is looked around in with a canvas, and shown flat again with the button', async () => {
    await render(createElement(Drawer, { file: CLIP }))
    const video = document.querySelector('video')!
    Object.defineProperty(video, 'videoWidth', { value: 4096 })
    Object.defineProperty(video, 'videoHeight', { value: 2048 })
    video.dispatchEvent(new Event('loadedmetadata'))

    await expect.element(page.getByRole('button', { name: '360° view' })).toBeVisible()
    await expect.poll(() => document.querySelector('canvas')).not.toBeNull()

    await userEvent.click(page.getByRole('button', { name: '360° view' }))
    await expect.element(page.getByRole('button', { name: 'Flat picture' })).toBeVisible()
    await expect.poll(() => document.querySelector('canvas')).toBeNull()
  })

  test('an ordinary video has no 360 view', async () => {
    await render(createElement(Drawer, { file: CLIP }))
    const video = document.querySelector('video')!
    Object.defineProperty(video, 'videoWidth', { value: 1920 })
    Object.defineProperty(video, 'videoHeight', { value: 1080 })
    video.dispatchEvent(new Event('loadedmetadata'))

    await expect.element(page.getByRole('button', { name: 'Trim', exact: false })).toBeVisible()
    expect(document.querySelector('canvas')).toBeNull()
  })

  test('turns to the other side of the sphere when it is dragged', async () => {
    await render(createElement(Drawer, { file: CLIP }))
    const video = document.querySelector('video')!
    const source = document.createElement('canvas')
    source.width = 256
    source.height = 128
    const paint = source.getContext('2d')!
    const repaint = setInterval(() => {
      paint.fillStyle = 'rgb(255,0,0)'
      paint.fillRect(0, 0, 128, 128)
      paint.fillStyle = 'rgb(0,0,255)'
      paint.fillRect(128, 0, 128, 128)
    }, 30)
    video.srcObject = source.captureStream(30)
    video.muted = true
    await video.play()
    Object.defineProperty(video, 'videoWidth', { value: 4096 })
    Object.defineProperty(video, 'videoHeight', { value: 2048 })
    video.dispatchEvent(new Event('loadedmetadata'))
    await expect.poll(() => document.querySelector('canvas')).not.toBeNull()
    const canvas = document.querySelector('canvas')!
    const centre = () => {
      const copy = document.createElement('canvas')
      copy.width = canvas.width
      copy.height = canvas.height
      const draw = copy.getContext('2d')!
      draw.drawImage(canvas, 0, 0)
      const [r, , b] = draw.getImageData(canvas.width >> 1, canvas.height >> 1, 1, 1).data
      return r! > b! ? 'red' : 'blue'
    }
    const box = canvas.getBoundingClientRect()
    const at = (dx: number) => ({
      bubbles: true,
      pointerId: 1,
      clientX: box.left + box.width / 2 + dx,
      clientY: box.top + box.height / 2
    })
    const before = await vi.waitFor(centre)

    canvas.dispatchEvent(new PointerEvent('pointerdown', at(0)))
    canvas.dispatchEvent(new PointerEvent('pointermove', at(box.width * 0.5)))
    canvas.dispatchEvent(new PointerEvent('pointerup', at(box.width * 0.5)))

    await expect.poll(centre).not.toBe(before)
    clearInterval(repaint)
  })
})
