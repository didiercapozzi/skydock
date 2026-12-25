import { t } from '@lingui/core/macro'
import { busyWith, changeBoard, jumpsOfMontage, passengerName, planOf } from '@skydock/scripts'
import { lookAtFiles } from '../../../../packages/skydock-scripts/src/storageLook'
import { uploadMontage } from '../../../../packages/skydock-scripts/src/uploadMontage'
import { connectFirst, refuse, theMontage } from './change'
import type { Intent } from './change'
import { reportedUpload } from './progress'
import { recordMontage } from './storage'

/* A montage goes up as its plan says — each item built once and sent to every destination it was put
   in — and the storage's own list of montages follows (RULES, Uploading a montage). */
const uploadMontageIntent: Intent = async ({ data, manifest, manifestPath, outputDir }) => {
  const group = theMontage(manifest, data.groupId)
  const groupIds = jumpsOfMontage(manifest, outputDir, group.id)
  const busy = busyWith({ groupIds }, ['process', 'render'])
  if (busy === 'processing') refuse(t`It is being processed — upload it once that is done.`)
  if (busy === 'rendering')
    refuse(
      t`Its film is being rendered — upload it once the render is done, or cancel the render to send the film as it was.`
    )
  const session = await connectFirst()
  const label = passengerName(group.passenger)
  const sent = await reportedUpload({ label, groupIds, outputDir }, async (sending) => {
    const plan = planOf(data.plan)
    const upload = await uploadMontage({ outputDir, manifest, group, session, plan, sending })
    const { record } = upload
    const { board } = await changeBoard(manifestPath, ({ groups }) => {
      const target = groups.find((g) => g.id === group.id)
      if (target)
        target.uploaded = { ...record, shareUrl: record.shareUrl ?? target.uploaded?.shareUrl }
    })
    return { ...upload, board }
  })
  if (!sent) return { uploadCancelled: true }
  const { board, uploaded, skipped, originsProblem } = sent
  const listing = await recordMontage(session, board, group.id)
  const { remote } = await lookAtFiles(session, manifestPath, board)
  const problems = [originsProblem, listing.storageProblem].filter(Boolean)
  return {
    storage: listing.storage,
    storageProblem: problems.join('; ') || undefined,
    remote,
    uploaded,
    skipped
  }
}

export { uploadMontageIntent }
