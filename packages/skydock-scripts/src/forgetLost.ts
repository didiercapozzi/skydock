import { dropFiles } from './boardFiles'
import { pathExists } from './lib/fs'
import { idsOf } from './lib/words'
import { parentOf } from './paths'
import { remoteMatches } from './fileStatus'
import type { RemoteListing } from './fileStatus'
import type { Manifest, ManifestFile, ManifestGroup } from './types'
import { goneFromStorage, uploadedFiles } from './upload'

const stillHere = async (file: ManifestFile) =>
  (
    await Promise.all(
      [file.path, file.processed?.path].map((path) => path !== undefined && pathExists(path))
    )
  ).some(Boolean)

type Listing = RemoteListing & { at?: number }

const sentBefore = ({ uploaded }: ManifestFile, { at = Infinity }: Listing) =>
  uploaded !== undefined && uploaded.at < at

const missingOnStorage = ({ uploaded }: ManifestFile, { dirs, sizes }: Listing) =>
  uploaded !== undefined &&
  dirs.includes(parentOf(uploaded.remotePath)) &&
  !(uploaded.remotePath in sizes)

const isLost = async (file: ManifestFile, remote: Listing) =>
  Boolean(file.freed) &&
  sentBefore(file, remote) &&
  missingOnStorage(file, remote) &&
  !(await stillHere(file))

const stillDelivered = (group: ManifestGroup, remote: RemoteListing) =>
  goneFromStorage(group.uploaded, remote).length < uploadedFiles(group.uploaded).length

const forgetLostFiles = async (manifest: Manifest, remote: Listing | null) => {
  if (!remote) return []
  const verdicts = await Promise.all(manifest.files.map((file) => isLost(file, remote)))
  const lost = manifest.files.filter((_, i) => verdicts[i])
  dropFiles(manifest, new Set(idsOf(lost)), (group) => stillDelivered(group, remote))
  return lost.map((file) => file.filename)
}

const unmarkTakenAway = ({ files }: Manifest, remote: Listing) => {
  const gone = files.filter(
    (file) => !file.freed && sentBefore(file, remote) && !remoteMatches(file, remote)
  )
  for (const file of gone) delete file.uploaded
  return gone.length > 0
}

export { forgetLostFiles, unmarkTakenAway }
