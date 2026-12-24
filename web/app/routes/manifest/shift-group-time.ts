import { saveManifest, shiftGroupTo } from '@skydock/scripts'
import { editsFollow } from '../../../../packages/skydock-scripts/src/editFollows'
import { boardAnswer } from '../../helpers/manifest'
import type { Intent } from './change'

/* A jump's files move in time together, so that its earliest file lands on the anchor (RULES,
   Times and dates). */
const shiftGroupTime: Intent = async ({
  data,
  manifest,
  manifestPath,
  outputDir,
  frozen,
  refuse,
  refuseFrozen
}) => {
  if (frozen.has(data.groupId ?? '')) return refuseFrozen()
  if (!data.groupId) return refuse('Shift needs a group id.')
  if (data.anchorEpoch === undefined || !Number.isFinite(data.anchorEpoch))
    return refuse('Shift needs a valid anchor time.')
  const target = manifest.groups.find((g) => g.id === data.groupId)
  if (!target) return refuse('Group not found.')
  if (target.files.length === 0) return refuse('Group has no files.')
  const were = structuredClone(manifest.groups)
  shiftGroupTo(manifest, target, data.anchorEpoch)
  const refused = await editsFollow({ outputDir, were, manifest })
  if (refused) return refuse(refused)
  await saveManifest(manifestPath, manifest)
  return boardAnswer(manifest)
}

export { shiftGroupTime }
