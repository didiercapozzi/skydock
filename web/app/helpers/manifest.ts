import {
  getOutputDir,
  idsInJumps,
  statProcessedOutputs,
  statProxies,
  statMontageArtifacts
} from '@skydock/scripts'
import type { Manifest } from '@skydock/scripts'

const boardAnswer = async (manifest: Manifest) => {
  const held = idsInJumps(manifest)
  return {
    groups: manifest.groups,
    looseFiles: manifest.files.filter((f) => !held.has(f.id)),
    destinations: manifest.destinations ?? [],
    outputs: await statProcessedOutputs(manifest),
    proxies: await statProxies(manifest, getOutputDir()),
    montages: await statMontageArtifacts(manifest, getOutputDir())
  }
}

export { boardAnswer }
