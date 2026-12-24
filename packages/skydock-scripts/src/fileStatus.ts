import type { OutputFact } from './boardAnswer'
import { reshapedOnBoard, sameEdits } from './boardChange'
import { parentOf } from './paths'
import type { ManifestFile } from './types'

type FileStatus = 'local' | 'processed' | 'uploaded'

const UPLOADED_LOCKED =
  'On the NAS — cropping, re-timing and moving are closed. Take it off the NAS to change it.'

type RemoteListing = { dirs: string[]; sizes: Record<string, number | null> }

type StatusContext = {
  output?: OutputFact
  remote?: RemoteListing | null
}

const sourceMatches = (file: ManifestFile, { source }: NonNullable<ManifestFile['processed']>) =>
  source.id === file.id &&
  source.size === file.size &&
  source.mtime === file.mtime &&
  sameEdits(source, file)

const outputMatches = (file: ManifestFile, output?: OutputFact) => {
  const record = file.processed
  if (!record || !output) return true
  if (!output.exists) return false
  return record.size === 0 || output.size === record.size
}

const remoteMatches = (file: ManifestFile, remote?: RemoteListing | null) => {
  const record = file.uploaded
  if (!record || !remote) return true
  if (!remote.dirs.includes(parentOf(record.remotePath))) return true
  if (!(record.remotePath in remote.sizes)) return false
  const size = remote.sizes[record.remotePath]
  return size === null || size === record.size
}

const fileStatus = (file: ManifestFile, context?: StatusContext): FileStatus => {
  if (file.freed) return 'uploaded'
  if (!file.processed) return 'local'
  if (!sourceMatches(file, file.processed)) return 'local'
  if (!outputMatches(file, context?.output)) return 'local'
  const uploaded = file.uploaded
  if (!uploaded) return 'processed'
  if (uploaded.localPath !== file.processed.path) return 'processed'
  if (uploaded.size !== file.processed.size && file.processed.size !== 0) return 'processed'
  return remoteMatches(file, context?.remote) ? 'uploaded' : 'processed'
}

const fileChanged = (file: ManifestFile, context?: StatusContext) =>
  Boolean(file.processed) && fileStatus(file, context) === 'local'

const uploadGate = (files: ManifestFile[], context?: (file: ManifestFile) => StatusContext) => {
  const needProcessing = files.filter((f) => fileStatus(f, context?.(f)) === 'local').length
  return {
    blocked: needProcessing > 0,
    needProcessing,
    message:
      needProcessing === 0
        ? null
        : `${needProcessing} file${needProcessing === 1 ? '' : 's'} need${
            needProcessing === 1 ? 's' : ''
          } processing`
  }
}

/* A montage hands over the files the board changed as copies, and the others as they are: only the changed
   ones can be owed a copy. */
const copiesOwed = (files: ManifestFile[], context?: (file: ManifestFile) => StatusContext) =>
  files.filter((f) => reshapedOnBoard(f) && fileStatus(f, context?.(f)) === 'local')

export { copiesOwed, fileChanged, fileStatus, remoteMatches, uploadGate, UPLOADED_LOCKED }
export type { FileStatus, RemoteListing, StatusContext }
