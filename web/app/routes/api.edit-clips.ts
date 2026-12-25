import { t } from '@lingui/core/macro'
import {
  changeBoard,
  getManifestPath,
  getOutputDir,
  idsOf,
  messageOf,
  openBoard
} from '@skydock/scripts'
import { z } from 'zod'
import { createValidatedFormAction, refuse } from '../../../packages/ui/forms/server'
import { catchUp } from '../../../packages/skydock-scripts/src/catchUp'
import { addToMontage, clipCandidates } from '../../../packages/skydock-scripts/src/montageAdd'
import { montageIn } from '../helpers/montage'
import { routingEngine } from '../helpers/routing'
import type { Route } from './+types/api.edit-clips'

const searchParamsArgs = z.object({ groupId: z.string() })

const actionArgs = z.object({
  intent: z.literal('add'),
  groupId: z.string(),
  fileIds: z.array(z.string()).min(1)
})

const loader = async ({ request }: Route.LoaderArgs) => {
  const { groupId } = routingEngine.parseSearchParams(searchParamsArgs, { request })
  try {
    const manifest = await openBoard(getManifestPath(getOutputDir()))
    const members = idsOf(montageIn(manifest, groupId).files)
    return Response.json({ ok: true, clips: clipCandidates(manifest, groupId), members })
  } catch (e) {
    return Response.json({ ok: false, reason: messageOf(e) })
  }
}

const action = createValidatedFormAction<Route.ActionArgs>()({
  schema: actionArgs,
  handler: async ({ data: { groupId, fileIds } }) => {
    const { answer } = await changeBoard(getManifestPath(getOutputDir()), async (manifest) => {
      montageIn(manifest, groupId)
      const { keys, freed } = await addToMontage(manifest, groupId, new Set(fileIds))
      if (keys.length === 0)
        refuse(
          freed > 0
            ? t`It is on the storage only — bring it back first.`
            : t`The film already has those clips, or they are no longer here.`
        )
      return { added: keys.length, freed }
    })
    void catchUp()
    return { ok: true, ...answer }
  }
})

export { action, actionArgs, loader, searchParamsArgs }
