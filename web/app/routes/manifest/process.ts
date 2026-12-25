import { t } from '@lingui/core/macro'
import {
  busyWith,
  cancelProcessing,
  groupsInScope,
  idsOf,
  messageOf,
  processJumps
} from '@skydock/scripts'
import { refuse, scopeOf } from './change'
import type { Intent } from './change'

const processIntent: Intent = ({ data, manifest, manifestPath, outputDir }) => {
  const scope = scopeOf(data)
  const { groupIds, destination } = scope
  if (busyWith(scope, ['upload']))
    refuse(t`It is being uploaded — process it again once the upload is done.`)
  const touched = groupIds || destination ? groupsInScope(manifest, scope) : manifest.groups
  if (busyWith({ groupIds: idsOf(touched) }, ['render']))
    refuse(
      t`Its film is being rendered from these copies — process it again once the render is done, or cancel it.`
    )
  void processJumps({
    manifestPath,
    outputDir,
    groupIds,
    destination,
    fileIds: data.fileIds
  }).catch((e) => console.warn(`[Process] ${messageOf(e)}`))
}

const cancelProcess: Intent = ({ data }) => {
  if (!cancelProcessing(data.jobId)) refuse(t`Nothing is being processed.`)
  return { processCancelled: true }
}

export { cancelProcess, processIntent }
