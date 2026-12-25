import { z } from 'zod'
import { getExtension, PHOTO_EXTENSIONS_SET } from '../constants'
import { isVideoFile } from '../plain'
import { run } from '../tools'
import { exiftoolPath, hasCommand } from '../utils'
import { jsonText } from './json'

const PHOTO_TAGS = ['DateTimeOriginal', 'CreateDate', 'MediaCreateDate']

const VIDEO_TAGS = [
  'CreateDate',
  'MediaCreateDate',
  'TrackCreateDate',
  'DateTimeOriginal',
  'ModifyDate'
]

const FILES_AT_ONCE = 500

const UTC_MAKERS = /^DJI\b/i

const answerSchema = jsonText.pipe(
  z.array(z.object({ SourceFile: z.string() }).catchall(z.unknown()))
)

type Tagged = z.infer<typeof answerSchema>[number]

const tagsOf = async (files: string[], tags: string[], options: string[] = []) => {
  const found: Tagged[] = []
  for (let from = 0; from < files.length; from += FILES_AT_ONCE) {
    const ran = await run(await exiftoolPath(), [
      '-j',
      '-q',
      ...options,
      ...tags.map((tag) => `-${tag}`),
      ...files.slice(from, from + FILES_AT_ONCE)
    ])
    found.push(...(answerSchema.safeParse(ran.stdout).data ?? []))
  }
  return found
}

const timeAmong = (tags: string[]) => (file: Tagged) =>
  tags
    .map((tag) => file[tag])
    .find((value): value is string => typeof value === 'string' && /^\d{4}:\d{2}:\d{2}/.test(value))

const keptInUtc = (file: Tagged) =>
  [file.Make, file.Encoder].some((maker) => UTC_MAKERS.test(String(maker ?? '')))

const readExifMap = async (files: string[]) => {
  const times = new Map<string, string>()
  if (files.length === 0 || !(await hasCommand('exiftool'))) return times
  const keep = (found: Tagged[], tags: string[]) => {
    for (const file of found) {
      const time = timeAmong(tags)(file)
      if (time) times.set(file.SourceFile, time)
    }
  }
  const videos = await tagsOf(files.filter(isVideoFile), ['Make', 'Encoder', ...VIDEO_TAGS])
  keep(
    videos.filter((video) => !keptInUtc(video)),
    VIDEO_TAGS
  )
  const utc = videos.filter(keptInUtc).map((video) => video.SourceFile)
  keep(await tagsOf(utc, VIDEO_TAGS, ['-api', 'QuickTimeUTC=1']), VIDEO_TAGS)
  const photos = files.filter((file) => PHOTO_EXTENSIONS_SET.has(getExtension(file)))
  keep(await tagsOf(photos, PHOTO_TAGS), PHOTO_TAGS)
  return times
}

export { readExifMap }
