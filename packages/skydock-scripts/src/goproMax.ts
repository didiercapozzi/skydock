import { run, runWatched } from './tools'
import { ffmpegPath, ffprobePath } from './utils'

const OVERLAP = 64

const STITCHED_WIDTH = 4096

const strip = (input: string, name: string, cube: number, gap: number) => {
  const shown = cube - gap
  const start = (shown - OVERLAP) / 2
  const far = 2 * cube + OVERLAP - gap
  const face = (id: string, from: number) => {
    const at = `${name}${id}`
    return (
      `[${at}]split=4[${at}a][${at}b][${at}c][${at}d];` +
      `[${at}a]crop=${start}:${cube}:${from}:0[${at}1];` +
      `[${at}b]crop=${OVERLAP}:${cube}:${from + start}:0[${at}2];` +
      `[${at}c]crop=${OVERLAP}:${cube}:${from + start + OVERLAP}:0[${at}3];` +
      `[${at}d]crop=${start}:${cube}:${from + start + 2 * OVERLAP}:0[${at}4];` +
      `[${at}2][${at}3]blend=all_expr='A*(1-(X+0.5)/${OVERLAP})+B*((X+0.5)/${OVERLAP})'[${at}5];` +
      `[${at}1][${at}5][${at}4]hstack=3,scale=${cube}:${cube}[${at}f]`
    )
  }
  return (
    `[${input}]split=3[${name}0][${name}1][${name}2];` +
    `${face('0', 0)};` +
    `[${name}1]crop=${cube}:${cube}:${cube + OVERLAP - gap}:0[${name}1f];` +
    `${face('2', far)};` +
    `[${name}0f][${name}1f][${name}2f]hstack=3[${name}row]`
  )
}

const stitchGraph = (width: number, height: number) => {
  const gap = (height * 3 + OVERLAP * 2 - width) / 2
  return [
    strip('0:v:0', 'a', height, gap),
    strip('0:v:1', 'b', height, gap),
    `[arow][brow]vstack,v360=input=eac:output=e:w=${STITCHED_WIDTH}:h=${STITCHED_WIDTH / 2}:interp=cubic,format=yuv420p[flat]`
  ].join(';')
}

const stitchGoProMax = async ({
  src,
  dest,
  width,
  height,
  seconds,
  onPercent
}: {
  src: string
  dest: string
  width: number
  height: number
  seconds: number
  onPercent?: (percent: number) => void
}) => {
  const ran = await runWatched(
    await ffmpegPath(),
    [
      '-hide_banner',
      '-loglevel',
      'error',
      '-y',
      '-i',
      src,
      '-filter_complex',
      stitchGraph(width, height),
      '-map',
      '[flat]',
      '-map',
      '0:a:0?',
      '-c:v',
      'libx264',
      '-preset',
      'veryfast',
      '-crf',
      '20',
      '-c:a',
      'copy',
      '-movflags',
      '+faststart',
      dest
    ],
    onPercent,
    seconds
  )
  return ran
}

const goproMaxShape = async (src: string) => {
  const ran = await run(await ffprobePath(), [
    '-v',
    'error',
    '-select_streams',
    'v',
    '-show_entries',
    'stream=width,height:format=duration',
    '-of',
    'json',
    src
  ])
  if (!ran.ok) return null
  const said = JSON.parse(ran.stdout) as {
    streams?: Array<{ width: number; height: number }>
    format?: { duration?: string }
  }
  const [one, two] = said.streams ?? []
  if (!one || !two || one.width !== two.width || one.height !== two.height) return null
  return { width: one.width, height: one.height, seconds: Number(said.format?.duration) || 0 }
}

export { goproMaxShape, stitchGoProMax, stitchGraph }
