import { jumpsOfMontage } from '@skydock/scripts'
import {
  deleteMontage,
  resetMontage,
  startEditAgain
} from '../../../../packages/skydock-scripts/src/resetMontage'
import { forgetWatched } from '../../../../packages/skydock-scripts/src/montageWatch'
import type { Manifest } from '@skydock/scripts'
import { refuseBusy } from './change'
import type { Intent } from './change'

/* Back to just named, keeping every decision — or undone altogether (RULES, Taking a montage
   back). Not while any jump of its folder is being processed, uploaded or rendered: taking it away
   underneath would leave half of it. */
const takeBack =
  (
    take: (
      manifest: Manifest,
      outputDir: string,
      groupId: string
    ) => Promise<{ groupIds: string[] }>
  ): Intent =>
  async ({ data, manifest, outputDir }) => {
    const { groupId = '' } = data
    refuseBusy({ groupIds: jumpsOfMontage(manifest, outputDir, groupId) })
    forgetWatched((await take(manifest, outputDir, groupId)).groupIds)
  }

const resetMontageIntent = takeBack(resetMontage)
const deleteMontageIntent = takeBack(deleteMontage)
const startEditAgainIntent = takeBack(startEditAgain)

export { deleteMontageIntent, resetMontageIntent, startEditAgainIntent }
