import { setTimeout as sleep } from 'node:timers/promises'
import type { StorageLook } from './boardAnswer'
import { keepBackupAsPlace } from './destinations'
import { forgetLostFiles } from './forgetLost'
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

const lookWith = async (session: NasSession, outputDir: string) => {
  const manifestPath = getManifestPath(outputDir)
  if (!(await loadManifestAsync(manifestPath))) return {}

  const { backupFolder } = session
  const { board: before, answer: placed } = await changeBoard(
    manifestPath,
    (board) => backupFolder !== undefined && keepBackupAsPlace(board, backupFolder)
  )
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
  return {
    remote,
    storage: await montagesThere(settled, board),
    changed: placed || forgotten.length > 0
  }
}

const lookAtStorage = async (outputDir: string): Promise<StorageLook> => {
  const session = await ensureNasSession()
  if (!session) return { nas: { connected: false, hostname: null, username: null } }
  const { hostname, username } = session
  const seen = await lookWith(session, outputDir).catch((e: unknown) => {
    console.warn(`[Board] What the storage holds could not be looked at: ${messageOf(e)}`)
    return {}
  })
  return { nas: { connected: true, hostname, username }, ...seen }
}

const PATIENCE_MS = 4000

const lookAtStorageSoon = (outputDir: string, patience = PATIENCE_MS): Promise<StorageLook> =>
  Promise.race([lookAtStorage(outputDir), sleep(patience, {})])

export { lookAtStorage, lookAtStorageSoon }
