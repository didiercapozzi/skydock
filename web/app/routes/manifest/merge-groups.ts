import { saveManifest, shiftGroupTo } from '@skydock/scripts'
import { editsFollow } from '../../../../packages/skydock-scripts/src/editFollows'
import { mergeJumps } from '../../../../packages/skydock-scripts/src/moveFiles'
import { boardAnswer } from '../../helpers/manifest'
import type { Intent } from './change'

/* Two jumps become one, and the one may be re-timed in the same move so that it starts, by its own run, at the anchor. */
const mergeGroupsIntent: Intent = async ({
  data,
  manifest,
  manifestPath,
  outputDir,
  frozen,
  refuse,
  refuseFrozen
}) => {
  if ([data.leftId, data.rightId].some((id) => frozen.has(id ?? ''))) return refuseFrozen()
  if (!data.leftId || !data.rightId) return refuse('Merge needs two group ids.')
  const were = structuredClone(manifest.groups)
  mergeJumps(manifest, data.leftId, data.rightId)
  const merged = manifest.groups.find((g) => g.id === data.leftId)
  if (merged && data.anchorEpoch !== undefined && Number.isFinite(data.anchorEpoch))
    shiftGroupTo(manifest, merged, data.anchorEpoch)
  const refused = await editsFollow({ outputDir, were, manifest })
  if (refused) return refuse(refused)
  await saveManifest(manifestPath, manifest)
  return boardAnswer(manifest)
}

export { mergeGroupsIntent }
