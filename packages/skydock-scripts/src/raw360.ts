import { getExtension } from './constants'
import { goproMaxShape, stitchGoProMax } from './goproMax'
import { insta360Shape, stitchInsta360 } from './insta360'
import { clockIn, otherLensOf } from './insta360Name'

type Raw = { name: string; films: string[]; dest: string; onPercent: (percent: number) => void }

const joinGoProMax = async ({ name, films: [src = ''], dest, onPercent }: Raw) => {
  const shape = await goproMaxShape(src)
  if (!shape) throw new Error(`${name} is not a GoPro Max film SkyDock can read.`)
  return stitchGoProMax({ src, dest, ...shape, onPercent })
}

const joinInsta360 = async ({ name, films, dest, onPercent }: Raw) => {
  const shape = await insta360Shape(films)
  if (shape === 'one lens') {
    const other = otherLensOf(name)
    throw new Error(
      `${name} holds only one of the two lenses${other ? `: drop it together with ${other}` : ''}.`
    )
  }
  if (!shape) throw new Error(`${name} is not an Insta360 360 film SkyDock can read.`)
  return stitchInsta360({ films, shape, clock: clockIn(name), dest, onPercent })
}

const flatten360 = async (raw: Raw) => {
  const joined = await (getExtension(raw.name) === 'insv' ? joinInsta360 : joinGoProMax)(raw)
  if (!joined.ok) throw new Error(`${raw.name} could not be turned into a flat film.`)
}

export { flatten360 }
