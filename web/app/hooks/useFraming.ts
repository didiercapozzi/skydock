import { fitRatio, isQuarterTurn, turnBy, turnedSize } from '@skydock/scripts/client'
import type { FrameCrop, Rotation } from '@skydock/scripts'
import { ratioOf, shapeOf, WHOLE_PICTURE } from '../helpers/shapes'
import type { Shape, Size } from '../helpers/shapes'
import { useStateOf } from './useStateOf'

const useFraming = ({
  of,
  size,
  frame,
  rotation,
  onFrame,
  onRotate
}: {
  of?: string
  size: Size
  frame: FrameCrop | null | undefined
  rotation: Rotation
  onFrame: (frame: FrameCrop | null) => void
  onRotate: (rotation: Rotation) => void
}) => {
  const [chosen, setChosen] = useStateOf<Shape | null>(of, null)
  const turned = turnedSize(size.width, size.height, rotation)
  const shape = frame ? (chosen ?? shapeOf(frame, turned)) : 'None'

  const choose = (next: Shape) => {
    const ratio = ratioOf(next, turned)
    setChosen(next)
    if (next === 'None') onFrame(null)
    else
      onFrame(
        ratio === null ? (frame ?? WHOLE_PICTURE) : fitRatio(ratio, turned.width, turned.height)
      )
  }
  const turn = (by: number) => {
    const next = turnBy(rotation, by)
    if (frame && isQuarterTurn(next) !== isQuarterTurn(rotation)) {
      const { width, height } = turnedSize(size.width, size.height, next)
      onFrame(fitRatio(ratioOf(shape, { width, height }) ?? width / height, width, height))
    }
    onRotate(next)
  }

  return {
    turned,
    shape,
    ratio: ratioOf(shape, turned),
    cut: shape === 'None' ? null : (frame ?? null),
    choose,
    forget: () => setChosen(null),
    turn
  }
}

type Framing = ReturnType<typeof useFraming>

export { useFraming }
export type { Framing }
