import { filesAmong } from './boardFiles'
import { pathExists } from './lib/fs'
import { oneMorePass } from './lib/passes'
import { untilQuiet } from './lib/quiet'
import { messageOf } from './lib/words'
import { following, inJob } from './live'
import { changeBoard, loadManifestAsync } from './manifest'
import { jumpMoments } from './momentsOfClip'
import { isStopped } from './tools'
import type { Manifest, ManifestFile } from './types'
import { getManifestPath, getOutputDir, hasCommand, isVideoFile, mapWithLimit } from './utils'

const needsMoments = async (file: ManifestFile) =>
  isVideoFile(file.path) &&
  !file.freed &&
  file.moments === undefined &&
  (await pathExists(file.path))

const canLook = async () => (await hasCommand('ffprobe')) && (await hasCommand('ffmpeg'))

const ensureMoments = async (
  manifest: Manifest,
  onFound?: (file: ManifestFile) => Promise<unknown>
) => {
  const needed = await mapWithLimit(manifest.files, 16, needsMoments)
  const todo = manifest.files.filter((_, index) => needed[index])
  if (todo.length === 0 || !(await canLook())) return 0
  const rows = todo.map((file) => ({ key: file.id, name: file.filename, size: 0 }))
  return inJob({ type: 'moments', label: '', rows }, async (finding) => {
    let found = 0
    for (const file of todo) {
      await untilQuiet()
      const { id: key } = file
      const reading = following('moments', key)
      finding.row({ key, at: 'now', part: 0 })
      try {
        const moments = await jumpMoments(file.path, (percent) => {
          reading.at(percent)
          finding.row({ key, at: 'now', part: percent / 100 })
        })
        if (isStopped()) return found
        file.moments = moments
        found++
        await onFound?.(file)
        reading.done(true, { moments })
        finding.row({ key, at: 'done' })
      } catch (e) {
        reading.done(false)
        finding.row({ key, at: 'failed', note: messageOf(e) })
      }
    }
    return found
  })
}

const buildMissingMoments = oneMorePass(async (outputDir: string = getOutputDir()) => {
  const manifestPath = getManifestPath(outputDir)
  const manifest = await loadManifestAsync(manifestPath)
  if (!manifest) return 0
  return ensureMoments(manifest, ({ id, moments }) =>
    changeBoard(manifestPath, (board) => {
      for (const file of filesAmong(board, new Set([id]))) file.moments ??= moments
    })
  )
})

export { buildMissingMoments, ensureMoments, needsMoments }
