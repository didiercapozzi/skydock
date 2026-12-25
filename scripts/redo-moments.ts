import { copyFile } from 'node:fs/promises'
import { changeBoard, getManifestPath, getOutputDir } from '../packages/skydock-scripts/src/index'

const part = process.argv[2]?.toLowerCase() ?? ''
const manifestPath = getManifestPath(getOutputDir())

const { answer: cleared } = await changeBoard(manifestPath, async (board) => {
  await copyFile(manifestPath, `${manifestPath}.before-moments`)
  const found = board.files.filter(
    (file) => file.moments !== undefined && file.filename.toLowerCase().includes(part)
  )
  for (const file of found) {
    delete file.moments
    delete file.foundMoments
  }
  return found.length
})
console.log(`${cleared} clip(s) forgot their jump. Press Scan on the board to find it again.`)
