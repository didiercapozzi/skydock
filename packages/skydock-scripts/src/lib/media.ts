import { z } from 'zod'
import { run } from '../tools'
import { ffprobePath, hasCommand } from '../utils'
import { jsonText } from './json'

const mediaSeconds = async (target: string) => {
  if (!(await hasCommand('ffprobe'))) return null
  const ran = await run(await ffprobePath(), [
    '-v',
    'error',
    '-show_entries',
    'format=duration',
    '-of',
    'default=nw=1:nk=1',
    target
  ])
  if (!ran.ok) return null
  const parsed = Number.parseFloat(ran.stdout.trim())
  return Number.isFinite(parsed) ? parsed : null
}

const filmFactsSchema = jsonText.pipe(
  z.object({
    format: z.object({ duration: z.coerce.number().positive() }),
    streams: z.array(
      z.object({
        codec_type: z.string().optional(),
        width: z.number().default(0),
        height: z.number().default(0),
        side_data_list: z.array(z.object({ rotation: z.number().optional() })).default([])
      })
    )
  })
)

const filmFacts = async (target: string) => {
  if (!(await hasCommand('ffprobe'))) return null
  const ran = await run(await ffprobePath(), [
    '-v',
    'error',
    '-show_entries',
    'format=duration:stream=codec_type,width,height:stream_side_data=rotation',
    '-of',
    'json',
    target
  ])
  const { data } = filmFactsSchema.safeParse(ran.stdout)
  if (!ran.ok || !data) return null
  const film = data.streams.find((one) => one.codec_type === 'video')
  const onItsSide = film?.side_data_list.some((one) => Math.abs(one.rotation ?? 0) % 180 === 90)
  const [width, height] = [film?.width ?? 0, film?.height ?? 0]
  return {
    seconds: data.format.duration,
    sound: data.streams.some((one) => one.codec_type === 'audio'),
    ...(onItsSide ? { width: height, height: width } : { width, height })
  }
}

export { filmFacts, mediaSeconds }
