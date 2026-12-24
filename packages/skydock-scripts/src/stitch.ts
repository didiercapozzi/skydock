import { z } from 'zod'
import { jsonText } from './lib/json'
import { run, runWatched } from './tools'
import { ffmpegPath, ffprobePath } from './utils'

type Joined = { dest: string; seconds: number; onPercent?: (percent: number) => void }

const STITCHED_WIDTH = 4096

const STITCHED_HEIGHT = STITCHED_WIDTH / 2

const probedSchema = jsonText.pipe(
  z.object({
    streams: z.array(
      z.object({
        width: z.number(),
        height: z.number(),
        disposition: z.object({ attached_pic: z.number() }).partial().optional()
      })
    ),
    format: z.object({ duration: z.coerce.number().catch(0) }).partial()
  })
)

const picturesIn = async (src: string) => {
  const ran = await run(await ffprobePath(), [
    '-v',
    'error',
    '-select_streams',
    'v',
    '-show_entries',
    'stream=width,height:stream_disposition=attached_pic:format=duration',
    '-of',
    'json',
    src
  ])
  const said = probedSchema.safeParse(ran.stdout)
  if (!ran.ok || !said.success) return null
  return {
    pictures: said.data.streams
      .filter((one) => !one.disposition?.attached_pic)
      .map(({ width, height }) => ({ width, height })),
    seconds: said.data.format.duration ?? 0
  }
}

const writeFlat = async ({
  films,
  graph,
  createdAt,
  dest,
  seconds,
  onPercent
}: Joined & { films: string[]; graph: string; createdAt?: string }) =>
  runWatched(
    await ffmpegPath(),
    [
      '-hide_banner',
      '-loglevel',
      'error',
      '-y',
      ...films.flatMap((film) => ['-i', film]),
      '-filter_complex',
      graph,
      '-map',
      '[flat]',
      '-map',
      '0:a:0?',
      '-c:v',
      'libx264',
      '-preset',
      'veryfast',
      '-crf',
      '16',
      '-c:a',
      'copy',
      ...(createdAt ? ['-metadata', `creation_time=${createdAt}`] : []),
      '-movflags',
      '+faststart',
      dest
    ],
    onPercent,
    seconds
  )

export { picturesIn, STITCHED_HEIGHT, STITCHED_WIDTH, writeFlat }
export type { Joined }
