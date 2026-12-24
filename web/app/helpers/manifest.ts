import {
  getOutputDir,
  idsInJumps,
  openBoard,
  statProcessedOutputs,
  statProxies,
  statMontageArtifacts
} from '@skydock/scripts'
import type { Manifest } from '@skydock/scripts'

const now = () => performance.timeOrigin + performance.now()

const boardAnswer = async (manifest: Manifest, at = now()) => {
  const held = idsInJumps(manifest)
  return {
    at,
    groups: manifest.groups,
    looseFiles: manifest.files.filter((f) => !held.has(f.id)),
    destinations: manifest.destinations ?? [],
    outputs: await statProcessedOutputs(manifest),
    proxies: await statProxies(manifest, getOutputDir()),
    montages: await statMontageArtifacts(manifest, getOutputDir())
  }
}

const boardNow = async (manifestPath: string) => {
  const at = now()
  return boardAnswer(await openBoard(manifestPath), at)
}

export { boardAnswer, boardNow, now }
