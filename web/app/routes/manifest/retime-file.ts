import { retimeFile, saveManifest } from '@skydock/scripts'
import { editsFollow } from '../../../../packages/skydock-scripts/src/editFollows'
import { boardAnswer } from '../../helpers/manifest'
import type { Intent } from './change'

/* One file's time corrected on its own (RULES, Times and dates). An uploaded file is past editing,
   and a freed montage takes no change at all. */
const retimeFileIntent: Intent = async ({
  data,
  manifest,
  manifestPath,
  outputDir,
  frozenFiles,
  refuse,
  refuseFrozen
}) => {
  const id = data.fileIds?.[0]
  if (!id || (data.fileIds?.length ?? 0) > 1) return refuse('Correct one file at a time.')
  if (data.anchorEpoch === undefined || !Number.isFinite(data.anchorEpoch))
    return refuse('That is not a time.')
  if (frozenFiles.has(id)) return refuseFrozen()
  if (manifest.files.some((f) => f.id === id && f.uploaded))
    return refuse('This file is on the storage — uploaded is the end of editing.')
  const were = structuredClone(manifest.groups)
  if (!retimeFile(manifest, id, data.anchorEpoch))
    return refuse('That file is no longer on the board.')
  const refused = await editsFollow({ outputDir, were, manifest })
  if (refused) return refuse(refused)
  await saveManifest(manifestPath, manifest)
  return boardAnswer(manifest)
}

export { retimeFileIntent }
