import {
  ensureNasSession,
  getManifestPath,
  getOutputDir,
  messageOf,
  openBoard
} from '@skydock/scripts'
import { z } from 'zod'
import { createValidatedFormAction } from '../../../packages/ui/forms/server'
import { setShareLink } from '../../../packages/skydock-scripts/src/nas'
import { withinStorage } from '../../../packages/skydock-scripts/src/storageFolder'

const actionArgs = z.object({
  intent: z.enum(['create', 'remove']),
  path: z.string()
})

const action = createValidatedFormAction()({
  schema: actionArgs,
  handler: async ({ data, errors }) => {
    try {
      const session = await ensureNasSession()
      if (!session) throw new Error('Connect the storage first.')
      const manifest = await openBoard(getManifestPath(getOutputDir()))
      if (!withinStorage(manifest, session, data.path))
        throw new Error('That file is not in a folder SkyDock delivers into.')
      const url = await setShareLink(session, data.path, data.intent === 'create')
      return { path: data.path, shareUrl: url ?? null }
    } catch (e) {
      errors.addGlobalError(messageOf(e))
      return errors.toResponse(422)
    }
  }
})

export { action, actionArgs }
