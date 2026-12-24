import { t } from '@lingui/core/macro'
import { getOutputDir } from '@skydock/scripts'
import { z } from 'zod'
import { createValidatedFormAction, refuse } from '../../../packages/ui/forms/server'
import { imageSources, musicSources } from '../../../packages/skydock-scripts/src/filmEdit'
import { filmTemplateSchema } from '../../../packages/skydock-scripts/src/filmTemplate'
import {
  createFilmTemplate,
  deleteFilmTemplate,
  duplicateFilmTemplate,
  listFilmTemplates,
  renameFilmTemplate,
  saveFilmTemplate,
  updateFilmTemplate
} from '../../../packages/skydock-scripts/src/filmTemplateFiles'

const actionArgs = z.object({
  intent: z.enum(['save', 'update', 'create', 'rename', 'duplicate', 'delete']),
  name: z.string(),
  to: z.string().optional(),
  template: filmTemplateSchema.optional(),
  replace: z.boolean().optional()
})

const loader = async () => {
  const outputDir = getOutputDir()
  const [templates, music, images] = await Promise.all([
    listFilmTemplates(outputDir),
    musicSources(outputDir),
    imageSources(outputDir)
  ])
  return Response.json({ ...templates, music, images })
}

const action = createValidatedFormAction()({
  schema: actionArgs,
  handler: async ({ data: { intent, name, to = '', template, replace = false } }) => {
    const outputDir = getOutputDir()
    const given = () => template ?? refuse(t`That film template can't be read.`)
    const made = {
      save: () => saveFilmTemplate({ outputDir, name, template: given(), replace }),
      update: () => updateFilmTemplate(outputDir, name, given()),
      create: () => createFilmTemplate(outputDir, name),
      rename: () => renameFilmTemplate(outputDir, name, to),
      duplicate: () => duplicateFilmTemplate(outputDir, name),
      delete: () => deleteFilmTemplate(outputDir, name).then(() => name)
    }
    return { ok: true, name: await made[intent]() }
  }
})

export { action, actionArgs, loader }
