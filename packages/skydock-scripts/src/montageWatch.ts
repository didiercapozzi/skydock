import { whileWatched } from './lib/watching'
import { publish } from './live'
import { loadManifestAsync, pairStamp } from './manifest'
import { factOf, isNamedMontage, montageArtifacts, secondsOf } from './montageArtifacts'
import type { Manifest } from './types'
import { getManifestPath, hasCommand } from './utils'
import { passengerOf } from './workspace'

const EVERY_MS = 2000

const SETTLED_AFTER = 2

/* `told` is whether the board was told of the montage as it now is; a change makes it false, since the
   board may have heard of the change another way and be showing something else by now. `film` is the film
   it was last told of, none until it was told at all, which is what makes a film rendered again news and a
   film found at the start not. */
type Seen = { signature: string; unchanged: number; told: boolean; film: string | null }

type Watch = {
  seen: Map<string, Seen>
  manifest?: { stamp: string; value: Manifest | null }
}

declare global {
  var skydockMontageWatch: Watch | undefined
}

const watch = (): Watch => (globalThis.skydockMontageWatch ??= { seen: new Map() })

const manifestNow = async (outputDir: string) => {
  const state = watch()
  const manifestPath = getManifestPath(outputDir)
  const stamp = await pairStamp(manifestPath)
  if (stamp !== state.manifest?.stamp)
    state.manifest = { stamp, value: await loadManifestAsync(manifestPath) }
  return state.manifest.value
}

const lookAtMontages = async (outputDir: string) => {
  const manifest = await manifestNow(outputDir)
  const { seen } = watch()
  for (const group of manifest?.groups ?? []) {
    if (!isNamedMontage(group) || group.freed) continue
    const found = await montageArtifacts(outputDir, group)
    secondsOf(found)
    const film = found.film ? `${found.film.size}:${found.film.mtime}` : 'none'
    const signature = `${found.edit}|${film}`
    const before = seen.get(group.id)
    const same = before?.signature === signature
    const now = {
      signature,
      unchanged: same ? before.unchanged + 1 : 0,
      told: same && before.told,
      film: before?.film ?? null
    }
    seen.set(group.id, now)
    if (now.told || now.unchanged < SETTLED_AFTER) continue

    const fact = factOf(found)
    if (fact.film && fact.film.seconds === null && (await hasCommand('ffprobe'))) continue
    publish({
      kind: 'montage',
      groupId: group.id,
      who: passengerOf(group),
      fact,
      rendered: fact.film !== null && now.film !== null && now.film !== film
    })
    seen.set(group.id, { ...now, told: true, film })
  }
}

const watchMontages = whileWatched(EVERY_MS, lookAtMontages, () => {
  globalThis.skydockMontageWatch = undefined
})

/* What the board was told of a montage is no longer what it holds once the montage was taken back: it is
   looked at again from nothing, and told whatever it is found to be. */
const forgetWatched = (groupIds: string[]) => {
  for (const id of groupIds) watch().seen.delete(id)
}

export { forgetWatched, lookAtMontages, watchMontages }
