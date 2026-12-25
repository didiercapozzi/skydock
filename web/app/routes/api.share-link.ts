import { t } from '@lingui/core/macro'
import { getManifestPath, getOutputDir, openBoard } from '@skydock/scripts'
import { z } from 'zod'
import { createValidatedFormAction, refuse } from '../../../packages/ui/forms/server'
import { setShareLink } from '../../../packages/skydock-scripts/src/nas'
import { withinStorage } from '../../../packages/skydock-scripts/src/storageFolder'
import { connectFirst } from './manifest/change'

const actionArgs = z.object({
  intent: z.enum(['create', 'remove']),
  path: z.string()
})

const action = createValidatedFormAction()({
  schema: actionArgs,
  handler: async ({ data }) => {
    const session = await connectFirst()
    if (!withinStorage(await openBoard(getManifestPath(getOutputDir())), session, data.path))
      refuse(t`That file is not in a folder SkyDock delivers into.`)
    const url = await setShareLink(session, data.path, data.intent === 'create')
    return { path: data.path, shareUrl: url ?? null }
  }
})

export { action, actionArgs }
