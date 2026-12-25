import { fileStatus } from './fileStatus'
import { freeablePlace } from './freeable'
import { markFreed, problemsOf, refuseUnproved, takeOffThisMachine } from './freeing'
import { nowSeconds } from './lib/clock'
import { idsOf } from './lib/words'
import { inJob } from './live'
import { statProcessedOutputs } from './manifest'
import type { NasSession } from './nas'
import { isNamedMontage } from './montageArtifacts'
import type { Manifest } from './types'

const freeableIn = async (manifest: Manifest, destination: string) => {
  const outputs = await statProcessedOutputs(manifest)
  return freeablePlace(
    manifest.groups.filter((g) => g.destination === destination && !isNamedMontage(g)),
    manifest.files.filter((f) => f.destination === destination),
    (file) => fileStatus(file, { output: outputs[file.id] }) === 'uploaded'
  )
}

const freeDropzone = async ({
  manifest,
  outputDir,
  destination,
  session
}: {
  manifest: Manifest
  outputDir: string
  destination: string
  session: NasSession
}) => {
  const { jumps, files, kept } = await freeableIn(manifest, destination)
  if (files.length === 0)
    throw new Error(`Nothing of ${destination} is on the storage yet — upload it first.`)
  const groupIds = idsOf(jumps)
  const sent = files.flatMap(({ uploaded }) => uploaded ?? [])
  const total = sent.length + files.length + 1
  return inJob({ type: 'free-place', label: destination, total }, async (freeing) => {
    refuseUnproved(await problemsOf(sent, session, freeing))
    const gone = await takeOffThisMachine({ manifest, outputDir, files, groupIds, freeing })
    const result = { ...gone, groupIds, kept, freed: { at: nowSeconds(), bytes: 0 } }
    markFreed(manifest, result)
    return result
  })
}

export { freeDropzone }
