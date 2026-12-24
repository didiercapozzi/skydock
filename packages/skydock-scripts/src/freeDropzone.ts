import * as path from 'node:path'
import { fileStatus } from './fileStatus'
import { freeablePlace } from './freeable'
import { markFreed, proofOf, removeFile, removeTree } from './freeMontage'
import { nowSeconds } from './lib/clock'
import { idsOf } from './lib/words'
import { inJob } from './live'
import { statProcessedOutputs } from './manifest'
import type { NasSession } from './nas'
import { lastSegment } from './paths'
import { getCutProxyDir } from './proxy'
import { isNamedMontage } from './montageArtifacts'
import type { Manifest, ManifestFile } from './types'

const freeableIn = async (manifest: Manifest, destination: string) => {
  const outputs = await statProcessedOutputs(manifest)
  return freeablePlace(
    manifest.groups.filter((g) => g.destination === destination && !isNamedMontage(g)),
    manifest.files.filter((f) => f.destination === destination),
    (file) => fileStatus(file, { output: outputs[file.id] }) === 'uploaded'
  )
}

const proveOnStorage = async (
  files: ManifestFile[],
  session: NasSession,
  step: (name: string) => void
) => {
  const problems: string[] = []
  for (const file of files) {
    const sent = file.uploaded!
    step(lastSegment(sent.remotePath))
    const problem = await proofOf(sent, session)
    if (problem) problems.push(problem)
  }
  return problems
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
  return inJob(
    { type: 'free-place', label: destination, total: files.length * 2 + 1 },
    async (freeing) => {
      const problems = await proveOnStorage(files, session, (name) => {
        freeing.checking(name)
        freeing.step()
      })
      if (problems.length > 0)
        throw new Error(`Not freed, nothing was deleted: ${problems.join('; ')}.`)

      const going = new Set(idsOf(files))
      const originals = path.join(outputDir, 'original_files')
      const proxies = path.join(outputDir, 'proxies')
      const processed = path.join(outputDir, 'processed')
      const heldElsewhere = (file: ManifestFile) =>
        manifest.files.some(
          (other) => other.path === file.path && !other.freed && !going.has(other.id)
        )
      let bytes = 0
      const stayed = new Set<string>()
      for (const file of files) {
        freeing.working(file.filename)
        bytes += await removeFile(processed, file.processed?.path)
        if (heldElsewhere(file)) {
          stayed.add(file.id)
          freeing.step()
          continue
        }
        bytes += await removeFile(originals, file.path)
        if (file.proxy && file.proxy !== file.path) bytes += await removeFile(proxies, file.proxy)
        freeing.step()
      }
      for (const jump of jumps)
        bytes += await removeTree(proxies, getCutProxyDir(outputDir, jump.id))

      const result = {
        groupIds: idsOf(jumps),
        fileIds: [...going].filter((id) => !stayed.has(id)),
        bytes,
        kept,
        freed: { at: nowSeconds(), bytes: 0 }
      }
      markFreed(manifest, result)
      return result
    }
  )
}

export { freeDropzone }
