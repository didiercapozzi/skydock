import { t } from '@lingui/core/macro'
import { earlierMontagesDirs, messageOf, montagesRemoteDir, parentOf } from '@skydock/scripts'
import type { BoardAnswer, Manifest } from '@skydock/scripts'
import type { NasSession } from '../../../../packages/skydock-scripts/src/nas'
import {
  entryOfMontage,
  lostOnStorage,
  updateMontageIndex,
  upsert
} from '../../../../packages/skydock-scripts/src/montageIndex'
import type {
  MontageEntry,
  MontageIndex
} from '../../../../packages/skydock-scripts/src/montageIndex'

type Listing = Pick<BoardAnswer, 'storage' | 'storageProblem'>

/* The storage's list of montages changes after the work it describes, and never instead of it: if the
   list cannot be written, the upload or the freeing still stands, and the board says the list did not
   follow. The answer carries the list as it now is, and what the storage no longer holds of it, for
   the board to show. */
const recordOnStorage = async (
  session: NasSession,
  board: Manifest,
  folder: string,
  change: (index: MontageIndex) => void
) => {
  const dir = montagesRemoteDir(board, session) ?? parentOf(folder)
  try {
    const { montages } = await updateMontageIndex(session, dir, change, earlierMontagesDirs(board))
    return { storage: { montages, lost: await lostOnStorage(session, montages) } }
  } catch (e) {
    const reason = messageOf(e)
    return { storageProblem: t`the storage’s list of montages was not updated: ${reason}` }
  }
}

const recordMontage = async (
  session: NasSession,
  board: Manifest,
  groupId: string
): Promise<Listing> => {
  const group = board.groups.find((g) => g.id === groupId)
  const listed = group && entryOfMontage(group)
  return listed
    ? recordOnStorage(session, board, listed.entry.folder, (index) => upsert(index, listed.entry))
    : {}
}

const changeListed = async (
  session: NasSession,
  board: Manifest,
  folder: string,
  change: (entry: MontageEntry) => void
) => {
  let known = true
  const listing = await recordOnStorage(session, board, folder, ({ montages }) => {
    const entry = montages.find((one) => one.folder === folder)
    if (entry) change(entry)
    else known = false
  })
  return known ? listing : null
}

export { changeListed, recordMontage }
