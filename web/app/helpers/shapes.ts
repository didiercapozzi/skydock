import type { MessageDescriptor } from '@lingui/core'
import { msg } from '@lingui/core/macro'
import { isQuarterTurn, isWholeFrame } from '@skydock/scripts/client'
import type { FrameCrop, Rotation } from '@skydock/scripts'

type Size = { width: number; height: number }

type Shape = 'None' | 'Same' | '9:16' | '4:5' | '1:1' | '16:9' | 'Free'

const SHAPES: {
  shape: Shape
  name?: MessageDescriptor
  ratio?: number
  title: MessageDescriptor
}[] = [
  {
    shape: 'None',
    name: msg`None`,
    title: msg`Whole frame — the whole picture goes out as shot`
  },
  { shape: 'Same', name: msg`Same`, title: msg`Keep the shape this clip already has` },
  { shape: '9:16', ratio: 9 / 16, title: msg`Upright, for a phone` },
  { shape: '4:5', ratio: 4 / 5, title: msg`Portrait` },
  { shape: '1:1', ratio: 1, title: msg`Square` },
  { shape: '16:9', ratio: 16 / 9, title: msg`Widescreen` },
  { shape: 'Free', name: msg`Free`, title: msg`Drag the corners to any shape` }
]

const WHOLE_PICTURE: FrameCrop = { x: 0, y: 0, width: 1, height: 1 }

const isUncut = (frame: FrameCrop) => isWholeFrame({ ...frame, fill: undefined })

const ratioOf = (shape: Shape, { width, height }: Size) =>
  shape === 'Same' ? width / height : (SHAPES.find((one) => one.shape === shape)?.ratio ?? null)

const shapeOf = (frame: FrameCrop | null | undefined, turned: Size): Shape => {
  if (!frame || isUncut(frame)) return 'None'
  const aspect = (frame.width * turned.width) / (frame.height * turned.height)
  const near = (ratio?: number) => ratio !== undefined && Math.abs(ratio - aspect) / ratio < 0.02
  return near(turned.width / turned.height)
    ? 'Same'
    : (SHAPES.find(({ ratio }) => near(ratio))?.shape ?? 'Free')
}

const pictureStyle = ({ width, height }: Size, rotation: Rotation): React.CSSProperties => ({
  width: isQuarterTurn(rotation) ? `${(width / height) * 100}%` : '100%',
  height: isQuarterTurn(rotation) ? `${(height / width) * 100}%` : '100%',
  transform: `translate(-50%, -50%) rotate(${rotation}deg)`
})

export { isUncut, pictureStyle, ratioOf, shapeOf, SHAPES, WHOLE_PICTURE }
export type { Shape, Size }
