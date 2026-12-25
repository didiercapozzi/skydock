import type { StorageLook } from './boardAnswer'
import { keepBackupAsPlace } from './destinations'
import { forgetLostFiles, unmarkTakenAway } from './forgetLost'
import { messageOf } from './lib/words'
import { changeBoard, loadManifestAsync } from './manifest'
import { lostOnStorage, readMontageIndex } from './montageIndex'
import { ensureNasSession } from './nas'
import type { NasSession } from './nas'
import { learnStorage, settleListsDir } from './originIndex'
import type { Manifest } from './types'
import { earlierMontagesDirs, listRemoteFiles, montagesRemoteDir } from './upload'
import { getManifestPath } from './utils'

const montagesThere = async (session: NasSession, board: Manifest) => {
  const dir = montagesRemoteDir(board, session)
  if (!dir) return null
  try {
    const { montages } = await readMontageIndex(session, dir, earlierMontagesDirs(board))
    return { montages, lost: await lostOnStorage(session, montages) }
  } catch (e) {
    console.warn(`[Board] The storage's list of montages could not be read: ${messageOf(e)}`)
    return null
  }
}

const lookAtFiles = async (session: NasSession, manifestPath: string, listed: Manifest) => {
  const remote = await listRemoteFiles(listed, session)
  const { board, answer } = await changeBoard(manifestPath, async (saved) => ({
    forgotten: await forgetLostFiles(saved, remote),
    unmarked: unmarkTakenAway(saved, remote)
  }))
  const { forgotten, unmarked } = answer
  if (forgotten.length > 0)
    console.log(`[Board] Forgot ${forgotten.length} file(s) nowhere: ${forgotten.join(', ')}`)
  return { board, remote, changed: unmarked || forgotten.length > 0 }
}

const lookWith = async (session: NasSession, manifestPath: string) => {
  const { backupFolder } = session
  const { board: before, answer: placed } = await changeBoard(
    manifestPath,
    (board) => backupFolder !== undefined && keepBackupAsPlace(board, backupFolder)
  )
  const settled = (await settleListsDir(before)) ?? session
  const { board, remote, changed } = await lookAtFiles(settled, manifestPath, before)
  await learnStorage(board, settled, remote).catch((e: unknown) => {
    console.warn(`[Board] The storage's list of what it holds was not written: ${messageOf(e)}`)
  })
  return { remote, storage: await montagesThere(settled, board), changed: placed || changed }
}

const connectionOf = (session: NasSession | null) => ({
  connected: session !== null,
  hostname: session?.hostname ?? null,
  username: session?.username ?? null
})

const lookAs =
  (look: (session: NasSession, manifestPath: string, board: Manifest) => Promise<StorageLook>) =>
  async (outputDir: string): Promise<StorageLook> => {
    const session = await ensureNasSession()
    const nas = connectionOf(session)
    if (!session) return { nas }
    try {
      const manifestPath = getManifestPath(outputDir)
      const board = await loadManifestAsync(manifestPath)
      return { nas, ...(board && (await look(session, manifestPath, board))) }
    } catch (e) {
      console.warn(`[Board] What the storage holds could not be looked at: ${messageOf(e)}`)
      return { nas }
    }
  }

const lookAtStorage = lookAs(lookWith)

const checkStorage = lookAs(async (...asked) => {
  const { remote, changed } = await lookAtFiles(...asked)
  return { remote, changed }
})

export { checkStorage, connectionOf, lookAtFiles, lookAtStorage }
