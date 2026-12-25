import { t } from '@lingui/core/macro'
import { containCrop, withRatio } from '@skydock/scripts/client'
import type { FrameCrop } from '@skydock/scripts'
import { useRef } from 'react'
import { followPointer } from '../helpers/pointer'
import { clamp } from '../helpers/zoomView'

type Handle = 'nw' | 'ne' | 'sw' | 'se' | 'move'

const HANDLES: { corner: Exclude<Handle, 'move'>; style: string }[] = [
  {
    corner: 'nw',
    style: 'top-0 left-0 cursor-nwse-resize -translate-x-1/2 -translate-y-1/2'
  },
  {
    corner: 'ne',
    style: 'top-0 right-0 cursor-nesw-resize translate-x-1/2 -translate-y-1/2'
  },
  {
    corner: 'sw',
    style: 'bottom-0 left-0 cursor-nesw-resize -translate-x-1/2 translate-y-1/2'
  },
  {
    corner: 'se',
    style: 'bottom-0 right-0 cursor-nwse-resize translate-x-1/2 translate-y-1/2'
  }
]

const resized = (
  crop: FrameCrop,
  corner: Exclude<Handle, 'move'>,
  at: { x: number; y: number },
  ratio: number | null,
  frame: { width: number; height: number }
): FrameCrop => {
  const anchor = {
    x: corner === 'nw' || corner === 'sw' ? crop.x + crop.width : crop.x,
    y: corner === 'nw' || corner === 'ne' ? crop.y + crop.height : crop.y
  }
  const width = Math.abs(at.x - anchor.x)
  const height = Math.abs(at.y - anchor.y)
  const shaped = ratio
    ? withRatio({ ...crop, width, height }, ratio, frame.width, frame.height)
    : { ...crop, width, height }
  return containCrop({
    ...shaped,
    x: at.x < anchor.x ? anchor.x - shaped.width : anchor.x,
    y: at.y < anchor.y ? anchor.y - shaped.height : anchor.y
  })
}

const FrameCropper = ({
  crop,
  ratio,
  frame,
  onChange
}: {
  crop: FrameCrop
  ratio: number | null
  frame: { width: number; height: number }
  onChange?: (crop: FrameCrop) => void
}) => {
  const box = useRef<HTMLDivElement>(null)

  const grab = (handle: Handle) => (e: React.PointerEvent) => {
    const rect = box.current?.getBoundingClientRect()
    if (!onChange || !rect?.width) return
    e.preventDefault()
    e.stopPropagation()
    const placeOf = ({ clientX, clientY }: { clientX: number; clientY: number }) => ({
      x: clamp((clientX - rect.left) / rect.width, 0, 1),
      y: clamp((clientY - rect.top) / rect.height, 0, 1)
    })
    const from = placeOf(e)
    followPointer(e, (event) => {
      const at = placeOf(event)
      const moved = { ...crop, x: crop.x + at.x - from.x, y: crop.y + at.y - from.y }
      onChange(handle === 'move' ? containCrop(moved) : resized(crop, handle, at, ratio, frame))
    })
  }

  return (
    <div
      ref={box}
      className={`absolute inset-0 touch-none select-none ${onChange ? '' : 'pointer-events-none'}`}>
      <div className='pointer-events-none absolute inset-0 bg-veil/55' />
      <div
        role='presentation'
        aria-label={t`Part of the picture to keep`}
        onPointerDown={grab('move')}
        style={{
          left: `${crop.x * 100}%`,
          top: `${crop.y * 100}%`,
          width: `${crop.width * 100}%`,
          height: `${crop.height * 100}%`
        }}
        className='absolute cursor-move rounded-corner border-2 border-white'>
        <div className='absolute inset-0 rounded-corner bg-transparent backdrop-brightness-[1.8]' />
        {onChange &&
          HANDLES.map(({ corner, style }) => (
            <span
              key={corner}
              role='presentation'
              aria-label={t`Resize ${corner}`}
              onPointerDown={grab(corner)}
              className={`absolute h-2.5 w-2.5 rounded-corner bg-white shadow-ring-stage ${style}`}
            />
          ))}
      </div>
    </div>
  )
}

export { FrameCropper }
