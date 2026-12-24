import {
  getManifestPath,
  getOutputDir,
  openBoard,
  readRecordAsync,
  RECORD_UNREADABLE,
  scanMedia
} from '@skydock/scripts'
import { z } from 'zod'
import { createValidatedFormAction, refuse } from '../../../packages/ui/forms/server'
import { catchUp } from '../../../packages/skydock-scripts/src/catchUp'
import { copyAgain } from '../../../packages/skydock-scripts/src/cameraWatch'
import { boardAnswer } from '../helpers/manifest'

const actionArgs = z.object({ cameras: z.boolean().optional() })

const action = createValidatedFormAction()({
  schema: actionArgs,
  handler: async ({ data }) => {
    const outputDir = getOutputDir()
    const manifestPath = getManifestPath(outputDir)
    if ((await readRecordAsync(manifestPath)).unreadable) refuse(RECORD_UNREADABLE)
    if (data.cameras !== false) await copyAgain(outputDir)
    const scan = await scanMedia({ outputDir })
    void catchUp(outputDir)
    return { scan, ...(await boardAnswer(await openBoard(manifestPath))) }
  }
})

export { action, actionArgs }
