import { keepBackupAsPlace } from './destinations'
import { forgetLostFiles } from './forgetLost'
import { messageOf } from './lib/words'
import { changeBoard, loadManifestAsync } from './manifest'
import { lostOnStorage, readMontageIndex } from './montageIndex'
import type { MontageEntry } from './montageIndex'
import { ensureNasSession } from './nas'
import type { NasSession } from './nas'
import { learnStorage, settleListsDir } from './originIndex'
import type { Manifest } from './types'
import { earlierMontagesDirs, listRemoteFiles, montagesRemoteDir } from './upload'
import { getManifestPath } from './utils'

const NOT_CONNECTED = {
  nas: { connected: false, hostname: null, username: null },
  remote: null,
  storage: null
}

const montagesThere = async (session: NasSession, board: Manifest) => {
  const dir = montagesRemoteDir(board, session)
  if (!dir) return null
  try {
    const { montages } = await readMontageIndex(session, dir, earlierMontagesDirs(board))
    return { dir, montages, lost: await lostOnStorage(session, montages), problem: null }
  } catch (e) {
    const montages: MontageEntry[] = []
    return { dir, montages, lost: { folders: [], links: [] }, problem: messageOf(e) }
  }
}

const lookAtStorage = async (outputDir: string) => {
  const session = await ensureNasSession()
  if (!session) return NOT_CONNECTED
  const { hostname, username, backupFolder } = session
  const nas = { connected: true, hostname, username }
  const manifestPath = getManifestPath(outputDir)
  if (!(await loadManifestAsync(manifestPath))) return { nas, remote: null, storage: null }

  const { board: before } = await changeBoard(manifestPath, (board) => {
    if (backupFolder) keepBackupAsPlace(board, backupFolder)
  })
  const settled = (await settleListsDir(before)) ?? session
  const remote = await listRemoteFiles(before, settled)
  const { board, answer: forgotten } = await changeBoard(manifestPath, (saved) =>
    forgetLostFiles(saved, remote)
  )
  if (forgotten.length > 0)
    console.log(`[Board] Forgot ${forgotten.length} file(s) nowhere: ${forgotten.join(', ')}`)
  await learnStorage(board, settled, remote).catch((e: unknown) => {
    console.warn(`[Board] The storage's list of what it holds was not written: ${messageOf(e)}`)
  })
  return { nas, remote, storage: await montagesThere(settled, board) }
}

type StorageLook = {
  nas: { connected: boolean; hostname: string | null; username: string | null }
  remote: Awaited<ReturnType<typeof listRemoteFiles>> | null
  storage: Awaited<ReturnType<typeof montagesThere>>
}

const PATIENCE_MS = 4000

const lookAtStorageSoon = (outputDir: string): Promise<StorageLook> =>
  Promise.race([
    lookAtStorage(outputDir).catch(() => NOT_CONNECTED),
    new Promise<StorageLook>((resolve) => setTimeout(() => resolve(NOT_CONNECTED), PATIENCE_MS))
  ])

export { lookAtStorageSoon, NOT_CONNECTED }
export type { StorageLook }
