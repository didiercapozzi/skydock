import { rm } from 'node:fs/promises'
import * as path from 'node:path'
import { filesAmong } from './boardFiles'
import { hashFile, isUnder, statOrNull, walkFiles } from './lib/fs'
import { idsOf } from './lib/words'
import type { RunningJob } from './live'
import { dsmFileMd5 } from './nas'
import type { NasSession } from './nas'
import { lastSegment } from './paths'
import { getCutProxyDir, getProxyPath } from './proxy'
import type { Manifest, ManifestFile, ManifestGroup } from './types'
import { mapWithLimit, sizeOf } from './utils'

type Sent = NonNullable<ManifestFile['uploaded']>

type Freed = { groupIds: string[]; fileIds: string[]; freed: NonNullable<ManifestGroup['freed']> }

const isHash = (found: string | null, md5: string) => found?.toLowerCase() === md5.toLowerCase()

const wrongOnStorage = async (
  { md5, remotePath }: Sent,
  { hostname, sessionId }: NasSession
): Promise<string | null> => {
  const name = lastSegment(remotePath)
  const there = await dsmFileMd5(hostname, sessionId, remotePath)
  if (there === null) return `${name} could not be checked on the storage`
  return isHash(there, md5) ? null : `${name} on the storage is not the file that was sent`
}

const wrongSinceSent = async (file: Sent, session: NasSession): Promise<string | null> => {
  const changed = `${lastSegment(file.remotePath)} changed here since it was uploaded`
  if ((await statOrNull(file.localPath))?.size !== file.size) return changed
  const [here, there] = await Promise.all([
    hashFile(file.localPath).catch(() => null),
    wrongOnStorage(file, session)
  ])
  return isHash(here, file.md5) ? there : changed
}

const problemsOf = (
  sent: Sent[],
  session: NasSession,
  freeing: RunningJob,
  wrong = wrongSinceSent
) =>
  mapWithLimit(sent, 4, async (file) => {
    freeing.checking(lastSegment(file.remotePath))
    freeing.step()
    return wrong(file, session)
  })

const refuseUnproved = (problems: (string | null)[]) => {
  const found = problems.filter((problem) => problem !== null)
  if (found.length > 0) throw new Error(`Not freed, nothing was deleted: ${found.join('; ')}.`)
}

const removeUnder = async (root: string, target?: string) => {
  if (!target || !isUnder(target, root)) return 0
  const files = (await statOrNull(target))?.isDirectory() ? await walkFiles(target) : [target]
  const sizes = await mapWithLimit(files, 16, sizeOf)
  await rm(target, { recursive: true, force: true })
  return sizes.reduce((sum, size) => sum + size, 0)
}

const takeOffThisMachine = async ({
  manifest,
  outputDir,
  files,
  groupIds,
  freeing
}: {
  manifest: Manifest
  outputDir: string
  files: ManifestFile[]
  groupIds: string[]
  freeing: RunningJob
}) => {
  const going = new Set(idsOf(files))
  const isHeldElsewhere = ({ path: at }: ManifestFile) =>
    manifest.files.some((other) => other.path === at && !other.freed && !going.has(other.id))
  const proxies = path.join(outputDir, 'proxies')
  const gone: ManifestFile[] = []
  let bytes = 0
  for (const file of files) {
    freeing.working(file.filename)
    bytes += await removeUnder(path.join(outputDir, 'processed'), file.processed?.path)
    if (!isHeldElsewhere(file)) {
      bytes += await removeUnder(path.join(outputDir, 'original_files'), file.path)
      bytes += await removeUnder(proxies, getProxyPath(file, outputDir))
      gone.push(file)
    }
    freeing.step()
  }
  for (const id of groupIds) bytes += await removeUnder(proxies, getCutProxyDir(outputDir, id))
  return { bytes, fileIds: idsOf(gone) }
}

const markFreed = (manifest: Manifest, { groupIds, fileIds, freed }: Freed) => {
  for (const file of filesAmong(manifest, new Set(fileIds))) file.freed = true
  for (const group of manifest.groups) if (groupIds.includes(group.id)) group.freed = freed
}

export { markFreed, problemsOf, refuseUnproved, removeUnder, takeOffThisMachine, wrongOnStorage }
