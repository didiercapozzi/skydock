import { dropFiles } from './boardFiles'
import { pathExists } from './lib/fs'
import { idsOf } from './lib/words'
import { parentOf } from './paths'
import type { RemoteListing } from './fileStatus'
import type { Manifest, ManifestFile, ManifestGroup } from './types'
import { goneFromStorage, uploadedFiles } from './upload'

const stillHere = async (file: ManifestFile) =>
  (
    await Promise.all(
      [file.path, file.processed?.path].map((path) => path !== undefined && pathExists(path))
    )
  ).some(Boolean)

const missingOnStorage = (file: ManifestFile, remote: RemoteListing) => {
  const record = file.uploaded
  if (!record) return false
  if (!remote.dirs.includes(parentOf(record.remotePath))) return false
  return !(record.remotePath in remote.sizes)
}

const isLost = async (file: ManifestFile, remote: RemoteListing) =>
  Boolean(file.freed) && missingOnStorage(file, remote) && !(await stillHere(file))

const stillDelivered = (group: ManifestGroup, remote: RemoteListing) =>
  goneFromStorage(group.uploaded, remote).length < uploadedFiles(group.uploaded).length

const forgetLostFiles = async (manifest: Manifest, remote: RemoteListing | null) => {
  if (!remote) return []
  const verdicts = await Promise.all(manifest.files.map((file) => isLost(file, remote)))
  const lost = manifest.files.filter((_, i) => verdicts[i])
  dropFiles(manifest, new Set(idsOf(lost)), (group) => stillDelivered(group, remote))
  return lost.map((file) => file.filename)
}

export { forgetLostFiles }
