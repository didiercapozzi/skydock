import {
  busyWith,
  changeBoard,
  groupsInScope,
  idsOf,
  isNamedMontage,
  listRemoteFiles,
  pastCancelling,
  scopeKey,
  statProcessedOutputs,
  uploadGate,
  uploadScope
} from '@skydock/scripts'
import { filesOfPlace } from '../../../../packages/skydock-scripts/src/boardFiles'
import { connectFirst, refuse, scopeOf } from './change'
import type { Intent } from './change'
import { reportedUpload } from './progress'

/* A jump, several, or a whole place goes up to its folder on the storage, each file checked
   against what is already there before a byte moves (RULES, Network storage). */
const uploadGroup: Intent = async ({ data, manifest, manifestPath, outputDir }) => {
  const scope = scopeOf(data)
  const { destination } = scope
  if (!scope.groupIds && !destination) refuse('Upload needs a group or a destination.')
  const asked = groupsInScope(manifest, scope)
  if (asked.length > 0 && asked.every(isNamedMontage))
    refuse(
      'Upload a montage from its own card: its film and photos go to its folder and its original videos to the backup, which an upload of the whole folder cannot do.'
    )
  const groupIds = idsOf(asked)
  const busy = busyWith({ groupIds, destination }, ['process', 'render'])
  if (busy === 'processing') refuse('It is being processed — upload it once that is done.')
  if (busy === 'rendering')
    refuse('A film there is being rendered — upload it once the render is done.')
  const session = await connectFirst()
  const outputs = await statProcessedOutputs(manifest)
  const files = destination ? filesOfPlace(manifest, destination) : asked.flatMap((g) => g.files)
  const gate = uploadGate(files, (file) => ({ output: outputs[file.id] }))
  if (gate.blocked) refuse(`${gate.message} — process before uploading.`)
  const label = destination ?? asked.map((g) => g.label).join(', ')
  return reportedUpload(
    { key: scopeKey(scope), label, groupIds, destination, outputDir },
    async (report) => {
      const { uploaded, skipped, originsProblem, ...sent } = await uploadScope({
        outputDir,
        manifest,
        session,
        scope,
        ...report.hears
      })
      const proved = new Map(sent.files.map((verdict) => [verdict.localPath, verdict]))
      const { board } = await changeBoard(manifestPath, (saved) => {
        for (const file of saved.files) {
          const verdict = file.processed && proved.get(file.processed.path)
          if (verdict) file.uploaded = verdict
        }
      })
      report.done()
      const remote = await pastCancelling(() => listRemoteFiles(board, session))
      return { board, remote, uploaded, skipped, storageProblem: originsProblem }
    }
  )
}

export { uploadGroup }
