import { isWholeFrame, sameEdits } from '@skydock/scripts/client'
import type { FrameCrop } from '@skydock/scripts'
import type { ManifestFile } from '../components/types'
import { formatSize } from '../components/utils'

type Plan = { kept?: number; frame?: FrameCrop | null }

const percent = (share: number) => `${Math.max(share > 0 ? 1 : 0, Math.round(share * 100))}%`

const estimatedSize = ({ size, kept = 1, frame }: Plan & { size: number }) => {
  const area = !frame || isWholeFrame(frame) ? 1 : Math.max(0.01, frame.width * frame.height)
  return Math.round(size * Math.min(1, Math.max(0, kept)) * area)
}

const sizeAfter = (file: ManifestFile, plan?: Plan) => {
  const { processed } = file
  const made = processed?.source && sameEdits(processed.source, file) ? processed.size : undefined
  const after = made ?? estimatedSize({ size: file.size, ...plan })
  if (Math.abs(after - file.size) < Math.max(1, file.size * 0.01)) return ''
  return `${made === undefined ? '~' : ''}${formatSize(after)}`
}

const afterNote = (file: ManifestFile, plan?: Plan) => {
  const after = sizeAfter(file, plan)
  return after && ` → ${after}`
}

export { afterNote, estimatedSize, percent, sizeAfter }
