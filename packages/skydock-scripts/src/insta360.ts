import { z } from 'zod'
import { jsonText } from './lib/json'
import { picturesIn, STITCHED_HEIGHT, STITCHED_WIDTH, writeFlat } from './stitch'
import type { Joined } from './stitch'
import { run } from './tools'
import { exiftoolPath, hasCommand } from './utils'

type Lens = { x: number; y: number; fov: number }

type Shape = { layout: 'tracks' | 'halves' | 'files'; side: number; seconds: number }

const SEAM = 4

const UNKNOWN_LENS: Lens = { x: 0.5, y: 0.5, fov: 204 }

const RIM = 95

const RIM_OF: Record<string, number> = { 'Insta360 ONE X2': 91 }

const writtenSchema = jsonText.pipe(
  z.tuple([z.object({ Model: z.string().optional(), Parameters: z.string() })])
)

const lensesIn = (parameters: string, model?: string): [Lens, Lens] | null => {
  const [count, ...rest] = parameters.split(/[\s_]+/).map(Number)
  if (count !== 2 || rest.length !== 15 || rest.some((one) => !Number.isFinite(one))) return null
  const [width, height] = [rest[12]!, rest[13]!]
  const lane = width > height * 1.5 ? width / 2 : width
  const rim = RIM_OF[model ?? ''] ?? RIM
  const lensAt = (from: number): Lens => ({
    x: (rest[from + 1]! % lane) / lane,
    y: rest[from + 2]! / height,
    fov: (rim * lane) / rest[from]!
  })
  const lenses: [Lens, Lens] = [lensAt(0), lensAt(6)]
  const likely = lenses.every(
    ({ x, y, fov }) =>
      Math.abs(x - 0.5) < 0.05 && Math.abs(y - 0.5) < 0.05 && fov > 180 + SEAM && fov < 230
  )
  return likely ? lenses : null
}

const lensesOf = async (films: string[]): Promise<[Lens, Lens]> => {
  if (await hasCommand('exiftool'))
    for (const film of films) {
      const ran = await run(await exiftoolPath(), ['-ee', '-j', '-Model', '-Parameters', film])
      const said = writtenSchema.safeParse(ran.stdout)
      const lenses = said.success && lensesIn(said.data[0].Parameters, said.data[0].Model)
      if (lenses) return lenses
    }
  return [UNKNOWN_LENS, UNKNOWN_LENS]
}

const centred = ({ x, y }: Lens, side: number) => {
  const [right, down] = [x, y].map((at) => Math.round(((at - 0.5) * side) / 2) * 2) as [
    number,
    number
  ]
  const room = Math.max(Math.abs(right), Math.abs(down))
  if (room === 0) return ''
  const padded = side + 2 * room
  return `pad=${padded}:${padded}:${room}:${room},crop=${side}:${side}:${room + right}:${room + down},`
}

const SEEN_BY_SECOND = `255*clip((acos(clip(cos((Y/H-0.5)*PI)*cos((X/W-0.5)*2*PI),-1,1))*180/PI-${90 - SEAM / 2})/${SEAM},0,1)`

const dualFisheyeGraph = ({ layout, side }: Shape, lenses: [Lens, Lens]) => {
  const flattened = (input: string, lens: Lens, yaw: number, output: string) =>
    `${input}${centred(lens, side)}v360=input=fisheye:output=e:ih_fov=${lens.fov.toFixed(2)}:iv_fov=${lens.fov.toFixed(2)}:yaw=${yaw}:w=${STITCHED_WIDTH}:h=${STITCHED_HEIGHT}:interp=cubic,format=yuv420p[${output}]`
  const inputs = {
    tracks: ['[0:v:0]', '[0:v:1]'],
    files: ['[0:v:0]', '[1:v:0]'],
    halves: [`[left]crop=${side}:${side}:0:0,`, `[right]crop=${side}:${side}:${side}:0,`]
  }[layout]
  return [
    ...(layout === 'halves' ? ['[0:v:0]split[left][right]'] : []),
    flattened(inputs[0]!, lenses[0], 0, 'first'),
    flattened(inputs[1]!, lenses[1], 180, 'second'),
    `color=s=${STITCHED_WIDTH}x${STITCHED_HEIGHT}:r=1,format=yuv420p,trim=end_frame=1,geq=lum='${SEEN_BY_SECOND}':cb='${SEEN_BY_SECOND}':cr='${SEEN_BY_SECOND}'[seam]`,
    '[first][second][seam]maskedmerge[flat]'
  ].join(';')
}

const insta360Shape = async (films: string[]): Promise<Shape | 'one lens' | null> => {
  const said = await Promise.all(films.map(picturesIn))
  const [one, two] = said.flatMap((film) => film?.pictures ?? [])
  const seconds = said[0]?.seconds ?? 0
  if (!one) return null
  if (one.width === one.height * 2) return { layout: 'halves', side: one.height, seconds }
  if (one.width !== one.height) return null
  if (!two) return 'one lens'
  if (two.width !== one.width || two.height !== one.height) return null
  return { layout: said[0]!.pictures.length > 1 ? 'tracks' : 'files', side: one.width, seconds }
}

const stitchInsta360 = async ({
  films,
  shape,
  clock,
  ...joined
}: Omit<Joined, 'seconds'> & { films: string[]; shape: Shape; clock: string | null }) =>
  writeFlat({
    films: shape.layout === 'files' ? films : films.slice(0, 1),
    graph: dualFisheyeGraph(shape, await lensesOf(films)),
    seconds: shape.seconds,
    ...(clock ? { createdAt: `${clock}Z` } : {}),
    ...joined
  })

export { insta360Shape, lensesIn, stitchInsta360 }
