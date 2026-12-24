import { t } from '@lingui/core/macro'
import { changeBoard, idsOf } from '@skydock/scripts'
import { freeDropzone } from '../../../../packages/skydock-scripts/src/freeDropzone'
import { markFreed } from '../../../../packages/skydock-scripts/src/freeMontage'
import { connectFirst, refuseBusy } from './change'
import type { Intent } from './change'

/* Delete what of a dropzone is on the storage from this machine, once the storage is proved to hold
   it (RULES, Freeing space). The proof is the storage's own checksum, so it has to be reachable. Not
   while that place, or a jump filed there, is being processed or uploaded. */
const freeDropzoneIntent: Intent = async ({ data, manifest, manifestPath, outputDir }) => {
  const { destination = '' } = data
  refuseBusy({
    destination,
    groupIds: idsOf(manifest.groups.filter((g) => g.destination === destination))
  })
  const session = await connectFirst(t`freeing needs it to prove it holds the files`)
  const result = await freeDropzone({ manifest, outputDir, destination, session })
  await changeBoard(manifestPath, (saved) => markFreed(saved, result))
  const { bytes, fileIds, kept } = result
  return { freedPlace: { place: destination, bytes, files: fileIds.length, kept } }
}

export { freeDropzoneIntent }
