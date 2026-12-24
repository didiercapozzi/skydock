import { getOutputDir, subscribe, watchBoard, watchMontages } from '@skydock/scripts'
import { watchCameras } from '../../../packages/skydock-scripts/src/cameraWatch'
import { catchUp } from '../../../packages/skydock-scripts/src/catchUp'
import { watchDisk } from '../../../packages/skydock-scripts/src/diskSpace'
import { clearStaleIncoming } from '../../../packages/skydock-scripts/src/importFile'
import type { Route } from './+types/api.events'

const HEARTBEAT_MS = 15_000

const loader = ({ request }: Route.LoaderArgs) => {
  const encoder = new TextEncoder()
  const stream = new ReadableStream<Uint8Array>({
    start: (controller) => {
      const send = (text: string) => {
        try {
          controller.enqueue(encoder.encode(text))
        } catch {}
      }
      send(': listening\n\n')
      const unsubscribe = subscribe((event) => send(`data: ${JSON.stringify(event)}\n\n`))
      const outputDir = getOutputDir()
      void watchCameras(outputDir)
      clearStaleIncoming(outputDir)
      void catchUp(outputDir)
      const stopWatching = [watchDisk, watchMontages, watchBoard].map((watch) => watch(outputDir))
      const heartbeat = setInterval(() => send(': still here\n\n'), HEARTBEAT_MS)
      request.signal.addEventListener('abort', () => {
        clearInterval(heartbeat)
        for (const stop of [...stopWatching, unsubscribe]) stop()
        try {
          controller.close()
        } catch {}
      })
    }
  })
  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive'
    }
  })
}

export { loader }
