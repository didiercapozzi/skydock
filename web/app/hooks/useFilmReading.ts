import { t } from '@lingui/core/macro'
import {
  applyTemplate,
  DAY_TOKEN,
  editAnswerSchema,
  filmTemplatesAnswerSchema,
  NAME_TOKEN,
  slotEdit
} from '@skydock/scripts/client'
import { useEffect, useState } from 'react'
import type { z } from 'zod'
import { routingEngine } from '../helpers/routing'

type Film = Extract<z.infer<typeof editAnswerSchema>, { ok: true }> & { fade?: number | undefined }
type Reading = { film?: Film; refusal?: string }

const READ_AGAIN_MS = 2500
const MOST_READS = 240

const readMontage = async (groupId: string): Promise<Reading> => {
  const { data } = editAnswerSchema.safeParse(
    await routingEngine
      .loader({ url: '/api/edit', searchParamsArgs: { groupId } })
      .catch(() => null)
  )
  if (!data) return { refusal: t`The film could not be read.` }
  return data.ok ? { film: data } : { refusal: data.reason }
}

const readTemplate = async (name: string): Promise<Reading> => {
  const { data } = filmTemplatesAnswerSchema.safeParse(
    await routingEngine.loader({ url: '/api/film-templates' }).catch(() => null)
  )
  if (!data) return { refusal: t`The film could not be read.` }
  const { templates, music, images } = data
  const template = templates.find((one) => one.name === name)?.template
  if (!template) return { refusal: t`This film template is gone.` }
  const { edit } = applyTemplate(slotEdit(template.length), template, {
    name: NAME_TOKEN,
    day: DAY_TOKEN,
    music: null
  })
  return {
    film: {
      ok: true,
      title: name,
      edit,
      fade: template.fade,
      saved: true,
      sources: [],
      waiting: [],
      members: [],
      music,
      images,
      rendering: false,
      film: null,
      setAside: null,
      formats: []
    }
  }
}

const useFilmReading = ({ groupId, template }: { groupId: string; template?: string }) => {
  const [read, setRead] = useState<Reading & { times: number }>({ times: -1 })
  const [asked, setAsked] = useState({ times: 0, byItself: 0 })
  const { film, refusal } = read
  const reading = read.times !== asked.times
  const unfinished = film
    ? film.waiting.length > 0 || film.sources.some((one) => !one.still && one.small === false)
    : false
  const watching = unfinished && asked.byItself < MOST_READS

  useEffect(() => {
    let gone = false
    const answer = template === undefined ? readMontage(groupId) : readTemplate(template)
    void answer.then((now) => {
      if (!gone) setRead((last) => ({ film: last.film, ...now, times: asked.times }))
    })
    return () => {
      gone = true
    }
  }, [groupId, template, asked.times])

  useEffect(() => {
    if (!watching || reading) return
    const timer = setTimeout(
      () => setAsked(({ times, byItself }) => ({ times: times + 1, byItself: byItself + 1 })),
      READ_AGAIN_MS
    )
    return () => clearTimeout(timer)
  }, [watching, reading])

  return {
    film,
    refusal,
    reading,
    watching,
    again: () => setAsked(({ times }) => ({ times: times + 1, byItself: 0 }))
  }
}

export { useFilmReading }
export type { Film }
