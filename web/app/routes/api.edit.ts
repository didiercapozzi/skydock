import { t } from '@lingui/core/macro'
import * as path from 'node:path'
import {
  busyWith,
  getGroupProcessedDir,
  getManifestPath,
  getOutputDir,
  idsOf,
  jumpsOfMontage,
  messageOf,
  openBoard,
  passengerOf
} from '@skydock/scripts'
import { z } from 'zod'
import { createValidatedFormAction, refuse } from '../../../packages/ui/forms/server'
import { filmEditSchema } from '../../../packages/skydock-scripts/src/filmEditShape'
import {
  editPathOf,
  imageSources,
  firstEdit,
  montageSources,
  musicSources,
  readOrSetAside,
  saveEdit
} from '../../../packages/skydock-scripts/src/filmEdit'
import {
  availableFormats,
  formatRefusal,
  isRendering,
  renderFilm
} from '../../../packages/skydock-scripts/src/filmRender'
import { cutProxiesOf } from '../../../packages/skydock-scripts/src/montageClips'
import { estimateFor } from '../../../packages/skydock-scripts/src/filmEstimate'
import { filmNameOf } from '../../../packages/skydock-scripts/src/montageNames'
import { pathExists } from '../../../packages/skydock-scripts/src/lib/fs'
import { montageIn } from '../helpers/montage'
import { routingEngine } from '../helpers/routing'
import type { Route } from './+types/api.edit'

const searchParamsArgs = z.object({ groupId: z.string() })

const actionArgs = z.object({
  intent: z.enum(['save', 'render', 'estimate']),
  groupId: z.string(),
  edit: filmEditSchema
})

const editorOf = async (groupId: string) => {
  const outputDir = getOutputDir()
  const manifest = await openBoard(getManifestPath(outputDir))
  const group = montageIn(manifest, groupId)
  const { dir, baseName } = getGroupProcessedDir(outputDir, group)
  await cutProxiesOf(manifest, outputDir, group.id)
  const [{ sources, waiting }, { edit: saved, setAside }, music, images, formats, hasFilm] =
    await Promise.all([
      montageSources(outputDir, group),
      readOrSetAside(outputDir, editPathOf(outputDir, group)),
      musicSources(outputDir),
      imageSources(outputDir),
      availableFormats(),
      pathExists(path.join(dir, filmNameOf(baseName)))
    ])
  return {
    ok: true,
    title: passengerOf(group).trim() || group.label,
    edit: saved ?? firstEdit(group, sources),
    saved: saved !== null,
    setAside,
    sources,
    waiting: waiting.map((one) => ({ key: one.source.key ?? '', name: one.filename })),
    members: idsOf(group.files),
    music,
    images,
    rendering: isRendering(group.id),
    formats,
    film: hasFilm ? filmNameOf(baseName) : null
  }
}

const loader = async ({ request }: Route.LoaderArgs) => {
  const { groupId } = routingEngine.parseSearchParams(searchParamsArgs, { request })
  return Response.json(await editorOf(groupId).catch((e) => ({ ok: false, reason: messageOf(e) })))
}

const action = createValidatedFormAction<Route.ActionArgs>()({
  schema: actionArgs,
  handler: async ({ data: { intent, groupId, edit } }) => {
    const outputDir = getOutputDir()
    const manifest = await openBoard(getManifestPath(outputDir))
    const group = montageIn(manifest, groupId)
    if (intent === 'estimate') return { estimate: await estimateFor({ outputDir, group, edit }) }
    const editPath = editPathOf(outputDir, group)
    await readOrSetAside(outputDir, editPath)
    await saveEdit(editPath, edit)
    if (intent === 'save') return { saved: true, rendering: isRendering(groupId) }
    const groupIds = jumpsOfMontage(manifest, outputDir, groupId)
    const busy = busyWith({ groupIds }, ['process', 'upload'])
    if (busy === 'processing')
      refuse(t`Its copies are being processed — render it once that is done.`)
    if (busy === 'uploading')
      refuse(t`It is being uploaded — render it again once the upload is done.`)
    if (edit.clips.length === 0) refuse(t`Put at least one clip in the film.`)
    const unmakable = await formatRefusal(edit)
    if (unmakable) refuse(unmakable)
    if (isRendering(groupId)) refuse(t`This film is already being rendered.`)
    void renderFilm({ outputDir, group, edit }).catch((e) =>
      console.warn(`[Render] ${passengerOf(group)}: ${messageOf(e)}`)
    )
    return { saved: true, rendering: true }
  }
})

export { action, actionArgs, loader, searchParamsArgs }
