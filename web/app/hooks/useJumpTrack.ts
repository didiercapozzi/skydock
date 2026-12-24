import { jumpTrackSchema } from '@skydock/scripts/client'
import { z } from 'zod'
import { getTrackUrl } from '../components/utils'
import { useLoaded } from './useLoaded'

const answerSchema = z.object({ track: jumpTrackSchema.nullable() })

const useJumpTrack = (path: string | null) => {
  const { data, problem } = useLoaded({
    of: path,
    load: (signal) => fetch(getTrackUrl(path ?? ''), { signal }).then((answer) => answer.json()),
    schema: answerSchema,
    failed: 'unread'
  })
  return {
    track: data?.track ?? null,
    waiting: path !== null && data === null && problem === null
  }
}

export { useJumpTrack }
