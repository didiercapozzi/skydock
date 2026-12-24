import {
  busyWith,
  changeBoard,
  jumpsOfMontage,
  listRemoteFiles,
  montageUploadKey,
  passengerName,
  pastCancelling,
  planOf
} from '@skydock/scripts'
import { uploadMontage } from '../../../../packages/skydock-scripts/src/uploadMontage'
import { connectFirst, refuse } from './change'
import type { Intent } from './change'
import { reportedUpload } from './progress'
import { recordMontage } from './storage'

/* A montage goes up as its plan says — each item built once and sent to every destination it was put
   in — and the storage's own list of montages follows (RULES, Uploading a montage). */
const uploadMontageIntent: Intent = async ({ data, manifest, manifestPath, outputDir }) => {
  const group = manifest.groups.find((g) => g.id === data.groupId) ?? refuse('Group not found.')
  const groupIds = jumpsOfMontage(manifest, outputDir, group.id)
  const busy = busyWith({ groupIds }, ['process', 'render'])
  if (busy === 'processing')
    refuse('This montage is being processed — upload it once that is done.')
  if (busy === 'rendering')
    refuse(
      'Its film is being rendered — upload it once the render is done, or cancel the render to send the film as it was.'
    )
  const session = await connectFirst()
  const label = passengerName(group.passenger)
  return reportedUpload(
    { key: montageUploadKey(group.id), label, groupIds, outputDir },
    async (report) => {
      const { record, uploaded, skipped, originsProblem } = await uploadMontage({
        outputDir,
        manifest,
        group,
        session,
        plan: planOf(data.plan),
        ...report.hears
      })
      const { board } = await changeBoard(manifestPath, ({ groups }) => {
        const target = groups.find((g) => g.id === group.id)
        if (target)
          target.uploaded = { ...record, shareUrl: record.shareUrl ?? target.uploaded?.shareUrl }
      })
      report.done()
      return pastCancelling(async () => {
        const { storageProblem, ...listing } = {
          storageProblem: undefined,
          ...(await recordMontage(session, board, group.id))
        }
        const problems = [originsProblem, storageProblem].filter(Boolean)
        return {
          board,
          ...listing,
          storageProblem: problems.join('; ') || undefined,
          remote: await listRemoteFiles(board, session),
          uploaded,
          skipped
        }
      })
    }
  )
}

export { uploadMontageIntent }
