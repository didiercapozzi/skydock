import { t } from '@lingui/core/macro'
import { getManifestPath, getOutputDir, readRecordAsync, scanMedia } from '@skydock/scripts'
import { z } from 'zod'
import { createValidatedFormAction, refuse } from '../../../packages/ui/forms/server'
import { catchUp } from '../../../packages/skydock-scripts/src/catchUp'
import { copyAgain } from '../../../packages/skydock-scripts/src/cameraWatch'
import { boardNow } from '../helpers/manifest'

const actionArgs = z.object({ cameras: z.boolean().optional() })

const action = createValidatedFormAction()({
  schema: actionArgs,
  handler: async ({ data }) => {
    const outputDir = getOutputDir()
    const manifestPath = getManifestPath(outputDir)
    if ((await readRecordAsync(manifestPath)).unreadable)
      refuse(
        t`The board’s record could not be read — nothing was changed. Mend or put back manifest.json in the work folder.`
      )
    if (data.cameras !== false) await copyAgain(outputDir)
    const scan = await scanMedia({ outputDir })
    void catchUp(outputDir)
    return { scan, ...(await boardNow(manifestPath)) }
  }
})

export { action, actionArgs }
