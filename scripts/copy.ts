import { copyCamera } from '../packages/skydock-scripts/src/copy'
import { pathExists } from '../packages/skydock-scripts/src/lib/fs'

const cameras = process.argv.slice(2)
if (cameras.length === 0) {
  console.error('Usage: npm run copy -- <camera folder> [camera folder …]')
  process.exit(1)
}

for (const cameraDir of cameras) {
  if (!(await pathExists(cameraDir))) {
    console.error(`${cameraDir}: there is no such folder.`)
    process.exitCode = 1
    continue
  }
  const { copied, skipped, unreadable = [] } = await copyCamera({ cameraDir })
  console.log(`${cameraDir}: ${copied} copied, ${skipped} here already.`)
  if (unreadable.length > 0) console.error(`Could not be read: ${unreadable.join(', ')}`)
}
