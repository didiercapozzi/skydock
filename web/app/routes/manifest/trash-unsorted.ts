import { busySaid, busyWithFiles, changeBoard } from '@skydock/scripts'
import {
  dropFromBoard,
  trashUnsorted
} from '../../../../packages/skydock-scripts/src/trashUnsorted'
import { refuse, refuseFrozen } from './change'
import type { Intent } from './change'

/* Files nobody wants go to the bin, from Fresh files or out of a montage (RULES, Putting files in the
   bin). Not while a jump or a place holding one of them, or a copy of one, is being processed,
   uploaded or rendered: a file taken away underneath would leave what is made of it half made. Not out of a montage with an edit, whose project names its clips. */
const trashUnsortedIntent: Intent = async ({ data, manifest, manifestPath, outputDir }) => {
  const ids = new Set(data.fileIds)
  if (ids.size === 0) refuse('Select at least one file to put in the bin.')
  refuseFrozen(manifest, ids)
  const busy = busyWithFiles(manifest, ids)
  if (busy) refuse(busySaid(busy))
  await trashUnsorted(manifest, ids, outputDir)
  const { board } = await changeBoard(manifestPath, (saved) => dropFromBoard(saved, ids))
  return { board }
}

export { trashUnsortedIntent }
