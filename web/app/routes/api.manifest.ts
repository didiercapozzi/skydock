import {
  changeBoard,
  flushBoardChanges,
  getManifestPath,
  getOutputDir,
  messageOf,
  openBoard
} from '@skydock/scripts'
import type { Manifest } from '@skydock/scripts'
import type { Route } from './+types/api.manifest'
import { createValidatedFormAction } from '../../../packages/ui/forms/server'
import { boardAnswer } from '../helpers/manifest'
import { actionArgs } from './manifest/args'
import type { ActionData } from './manifest/args'
import { Refused } from './manifest/change'
import type { Change, Intent } from './manifest/change'
import { freeDropzoneIntent } from './manifest/free-dropzone'
import { freeMontageIntent } from './manifest/free-montage'
import { imported } from './manifest/imported'
import { markEmailed } from './manifest/mark-emailed'
import { lookAtBoard } from './manifest/look-at-board'
import { montageLink } from './manifest/montage-link'
import { destinationLink } from './manifest/destination-link'
import { cameraCopied } from './manifest/camera-copied'
import { copyFilesIntent } from './manifest/copy-files'
import { makeMontageIntent } from './manifest/make-montage'
import { resetFreshIntent } from './manifest/reset-fresh'
import { mergeGroupsIntent } from './manifest/merge-groups'
import { deleteJumpIntent } from './manifest/delete-jump'
import { markDone } from './manifest/mark-done'
import { openMontageFolder } from './manifest/open-folder'
import { moveFilesIntent } from './manifest/move-files'
import { copyBackIntent } from './manifest/copy-back'
import { fromBinIntent } from './manifest/from-bin'
import { bringBackIntent } from './manifest/from-storage'
import { playFile } from './manifest/play-file'
import { cancelProcess, processIntent } from './manifest/process'
import { regroupLoose } from './manifest/regroup-loose'
import { removeDestinationIntent } from './manifest/remove-destination'
import { saveGroups } from './manifest/save-groups'
import { retimeFileIntent } from './manifest/retime-file'
import { gatherFilesTime } from './manifest/shift-files-time'
import { redoMomentsIntent, resetMomentsIntent, setMomentIntent } from './manifest/set-moment'
import { shiftGroupTime } from './manifest/shift-group-time'
import { deleteMontageIntent, resetMontageIntent, startEditAgainIntent } from './manifest/take-back'
import { trashUnsortedIntent } from './manifest/trash-unsorted'
import { uploadGroup } from './manifest/upload-group'
import { cancelRender } from './manifest/render-cancel'
import { cancelUpload, uploadWait } from './manifest/upload-wait'
import { sendFilesIntent } from './manifest/send-files'
import { uploadMontageIntent } from './manifest/upload-montage'

const changes = {
  'save-groups': saveGroups,
  'merge-groups': mergeGroupsIntent,
  'shift-group-time': shiftGroupTime,
  'retime-file': retimeFileIntent,
  'gather-files-time': gatherFilesTime,
  'set-moment': setMomentIntent,
  'reset-moments': resetMomentsIntent,
  'move-files': moveFilesIntent,
  'copy-files': copyFilesIntent,
  'make-montage': makeMontageIntent,
  'delete-jump': deleteJumpIntent,
  'remove-destination': removeDestinationIntent,
  'regroup-loose': regroupLoose,
  'reset-fresh': resetFreshIntent,
  'reset-montage': resetMontageIntent,
  'delete-montage': deleteMontageIntent,
  'start-edit-again': startEditAgainIntent,
  'mark-done': markDone
} satisfies Partial<Record<ActionData['intent'], Change>>

const intents = {
  'look-at-board': lookAtBoard,
  'camera-copied': cameraCopied,
  imported,
  'play-file': playFile,
  'open-folder': openMontageFolder,
  'redo-moments': redoMomentsIntent,
  'copy-back': copyBackIntent,
  'bring-back': bringBackIntent,
  'from-bin': fromBinIntent,
  'trash-unsorted': trashUnsortedIntent,
  process: processIntent,
  'cancel-process': cancelProcess,
  'cancel-render': cancelRender,
  'upload-group': uploadGroup,
  'upload-montage': uploadMontageIntent,
  'send-files': sendFilesIntent,
  'upload-wait': uploadWait,
  'cancel-upload': cancelUpload,
  'free-montage': freeMontageIntent,
  'free-dropzone': freeDropzoneIntent,
  'mark-emailed': markEmailed,
  'montage-link': montageLink,
  'destination-link': destinationLink
} satisfies Record<Exclude<ActionData['intent'], keyof typeof changes>, Intent>

const isChange = (intent: ActionData['intent']): intent is keyof typeof changes => intent in changes

const answerOf = async (data: ActionData) => {
  const outputDir = getOutputDir()
  const manifestPath = getManifestPath(outputDir)
  const asked = (manifest: Manifest) => ({ data, manifest, manifestPath, outputDir })
  const { intent } = data
  if (isChange(intent)) {
    const change: Change = changes[intent]
    const { board, answer } = await changeBoard(manifestPath, (manifest) => change(asked(manifest)))
    return { ...(await boardAnswer(board)), ...answer }
  }
  await flushBoardChanges(manifestPath)
  const answer: Intent = intents[intent]
  const { board, ...said } = (await answer(asked(await openBoard(manifestPath)))) ?? {}
  return { ...(await boardAnswer(board ?? (await openBoard(manifestPath)))), ...said }
}

const action = createValidatedFormAction<Route.ActionArgs>()({
  schema: actionArgs,
  handler: async ({ data, errors }) => {
    try {
      return await answerOf(data)
    } catch (e) {
      if (!(e instanceof Refused)) console.warn(`[Board] ${data.intent} was not done:`, e)
      errors.addGlobalError(messageOf(e))
      return errors.toResponse(422)
    }
  }
})

export { action, actionArgs }
