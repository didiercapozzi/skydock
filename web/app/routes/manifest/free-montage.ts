import { t } from '@lingui/core/macro'
import { changeBoard, jumpsOfMontage } from '@skydock/scripts'
import { markFreed } from '../../../../packages/skydock-scripts/src/freeing'
import { freeMontage } from '../../../../packages/skydock-scripts/src/freeMontage'
import { connectFirst, refuseBusy } from './change'
import type { Intent } from './change'
import { recordMontage } from './storage'

/* Delete a montage from this machine, once the storage is proved to hold all of it (RULES, Freeing
   space). The proof is the storage's own checksum, so it has to be reachable. Not while any of its
   jumps is being processed, uploaded or rendered. */
const freeMontageIntent: Intent = async ({ data, manifest, manifestPath, outputDir }) => {
  const { groupId = '' } = data
  refuseBusy({ groupIds: jumpsOfMontage(manifest, outputDir, groupId) })
  const session = await connectFirst(t`freeing needs it to prove it holds the files`)
  const result = await freeMontage({ manifest, outputDir, groupId, session })
  const { board } = await changeBoard(manifestPath, (saved) => markFreed(saved, result))
  return {
    ...(await recordMontage(session, board, groupId)),
    freed: { bytes: result.bytes, files: result.fileIds.length, groupId }
  }
}

export { freeMontageIntent }
