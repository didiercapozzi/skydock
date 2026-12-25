import { plural, t } from '@lingui/core/macro'
import {
  busyWith,
  changeBoard,
  groupsInScope,
  idsOf,
  isNamedMontage,
  statProcessedOutputs,
  uploadGate,
  uploadScope
} from '@skydock/scripts'
import { filesOfPlace } from '../../../../packages/skydock-scripts/src/boardFiles'
import { lookAtFiles } from '../../../../packages/skydock-scripts/src/storageLook'
import { connectFirst, refuse, scopeOf } from './change'
import type { Intent } from './change'
import { reportedUpload } from './progress'

/* A jump, several, or a whole place goes up to its folder on the storage, each file checked
   against what is already there before a byte moves (RULES, Network storage). */
const uploadGroup: Intent = async ({ data, manifest, manifestPath, outputDir }) => {
  const scope = scopeOf(data)
  const { destination } = scope
  if (!scope.groupIds && !destination) refuse(t`Nothing was asked for.`)
  const asked = groupsInScope(manifest, scope)
  if (asked.length > 0 && asked.every(isNamedMontage))
    refuse(
      t`Upload a montage from its own card: its film and photos go to its folder and its original videos to the backup, which an upload of the whole folder cannot do.`
    )
  const groupIds = idsOf(asked)
  const busy = busyWith({ groupIds, destination }, ['process', 'render'])
  if (busy === 'processing') refuse(t`It is being processed — upload it once that is done.`)
  if (busy === 'rendering')
    refuse(t`A film there is being rendered — upload it once the render is done.`)
  const session = await connectFirst()
  const outputs = await statProcessedOutputs(manifest)
  const files = destination ? filesOfPlace(manifest, destination) : asked.flatMap((g) => g.files)
  const { needProcessing } = uploadGate(files, (file) => ({ output: outputs[file.id] }))
  if (needProcessing > 0)
    refuse(
      plural(needProcessing, {
        one: '# file needs processing — process before uploading.',
        other: '# files need processing — process before uploading.'
      })
    )
  const label = destination ?? asked.map((g) => g.label).join(', ')
  const destinations = destination ? [destination] : []
  const sent = await reportedUpload(
    { label, groupIds, destinations, outputDir },
    async (sending) => {
      const upload = await uploadScope({ outputDir, manifest, session, scope, sending })
      const proved = new Map(upload.files.map((verdict) => [verdict.localPath, verdict]))
      const { board } = await changeBoard(manifestPath, (saved) => {
        for (const file of saved.files) {
          const verdict = file.processed && proved.get(file.processed.path)
          if (verdict) file.uploaded = verdict
        }
      })
      return { ...upload, board }
    }
  )
  if (!sent) return { uploadCancelled: true }
  const { board, uploaded, skipped, originsProblem } = sent
  const { remote } = await lookAtFiles(session, manifestPath, board)
  return { remote, uploaded, skipped, storageProblem: originsProblem }
}

export { uploadGroup }
