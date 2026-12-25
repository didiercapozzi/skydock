import { whileWatched } from './lib/watching'
import { publish } from './live'
import { pairStamp, readRecordAsync, writtenHere } from './manifest'
import { getManifestPath } from './utils'

const EVERY_MS = 2000

type Watch = { seen: string | null; told: string | null }

declare global {
  var skydockManifestWatch: Watch | undefined
}

const watch = () => (globalThis.skydockManifestWatch ??= { seen: null, told: null })

const lookAtBoard = async (outputDir: string) => {
  const state = watch()
  const manifestPath = getManifestPath(outputDir)
  const stamp = await pairStamp(manifestPath)
  const settled = state.seen === stamp
  state.seen = stamp
  state.told ??= stamp
  if (!settled || state.told === stamp) return
  if (writtenHere().get(manifestPath) !== stamp) {
    if (!(await readRecordAsync(manifestPath)).manifest) return
    publish({ kind: 'board', stamp })
  }
  state.told = stamp
}

/* Processing and uploading are tasks of their own: the request that started one is long answered, or its
   page long gone, when it ends, and the board does not hear of the manifest this server wrote itself — so
   it is told, whatever the end. */
const tellBoard = async (manifestPath: string) =>
  publish({ kind: 'board', stamp: await pairStamp(manifestPath).catch(() => 'gone') })

const watchBoard = whileWatched(EVERY_MS, lookAtBoard, () => {
  globalThis.skydockManifestWatch = undefined
})

export { lookAtBoard, tellBoard, watchBoard }
