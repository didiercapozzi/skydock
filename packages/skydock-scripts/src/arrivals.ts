import { filesAmong } from './boardFiles'
import { groupNewFiles, looseFiles } from './clustering'
import type { Copied } from './copy'
import { stat } from 'node:fs/promises'
import { originalEntry } from './fileId'
import { changeBoard, changeBoardSoon } from './manifest'
import { getManifestPath } from './utils'

const putOnBoard = async (outputDir: string, { dest, id, shot }: Copied) => {
  const { size } = await stat(dest)
  changeBoardSoon(getManifestPath(outputDir), (board) => {
    if (!board.files.some((f) => f.id === id))
      board.files.push(originalEntry({ path: dest, id, mtime: shot, size }))
  })
}

const gatherArrivals = async (outputDir: string, ids: string[]) => {
  const arrived = new Set(ids)
  const { answer } = await changeBoard(getManifestPath(outputDir), (board) => {
    const loose = looseFiles(board).filter((f) => arrived.has(f.id))
    groupNewFiles(board, loose)
    return filesAmong(board, arrived).length
  }).catch(() => ({ answer: 0 }))
  return answer
}

export { gatherArrivals, putOnBoard }
