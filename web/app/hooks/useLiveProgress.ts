import { t } from '@lingui/core/macro'
import { jsonText, liveEventSchema } from '@skydock/scripts/client'
import type { LiveEvent } from '@skydock/scripts'
import { useEffect, useEffectEvent } from 'react'
import { routingEngine } from '../helpers/routing'
import { forgetLive, takeLive } from './liveStore'

const tellUploadEnded = (event: LiveEvent) => {
  if (event.kind !== 'job' || event.type !== 'upload') return
  const { id, label, outcome, reason, stage } = event
  if ((stage !== 'done' && stage !== 'failed') || outcome?.state === 'stopped') return
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return
  if (document.hasFocus()) return
  new Notification(stage === 'done' ? t`Upload finished` : t`Upload failed`, {
    body: stage === 'done' ? label : [label, reason].filter(Boolean).join(' — '),
    tag: `upload:${id}`
  })
}

const useLiveProgress = (hear: (event: LiveEvent) => void, on = true) => {
  const heard = useEffectEvent(hear)
  useEffect(() => {
    if (!on) return
    forgetLive()
    const source = new EventSource(routingEngine.href({ url: '/api/events' }))
    source.onmessage = ({ data }) => {
      const { data: event } = jsonText.pipe(liveEventSchema).safeParse(String(data))
      if (!event) return
      tellUploadEnded(event)
      takeLive(event)
      heard(event)
    }
    return () => source.close()
  }, [on])
}

export { useLiveProgress }
