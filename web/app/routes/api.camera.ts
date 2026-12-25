import { t } from '@lingui/core/macro'
import { getManifestPath, getOutputDir, jobsUnderWay, openBoard } from '@skydock/scripts'
import { z } from 'zod'
import { createValidatedFormAction, refuse } from '../../../packages/ui/forms/server'
import {
  deleteFromCameras,
  listCameras,
  lookAtCameras
} from '../../../packages/skydock-scripts/src/cameraFiles'
import { ejectCamera } from '../../../packages/skydock-scripts/src/ejectCamera'
import {
  answerCamera,
  copyAgain,
  stopCameraCopy
} from '../../../packages/skydock-scripts/src/cameraWatch'

const loader = async () => Response.json({ cameras: await lookAtCameras(getOutputDir()) })

const actionArgs = z.object({
  paths: z.array(z.string()).optional(),
  copy: z.string().optional(),
  stop: z.boolean().optional(),
  remember: z.object({ key: z.string(), auto: z.boolean(), copy: z.boolean() }).optional(),
  forget: z.string().optional(),
  auto: z.object({ key: z.string(), on: z.boolean() }).optional(),
  eject: z.string().optional(),
  copyFiles: z.object({ mount: z.string(), paths: z.array(z.string()) }).optional()
})

const copyFrom = async (mount: string, only?: Set<string>) => {
  if ((await copyAgain(getOutputDir(), mount, undefined, only)) === 0)
    refuse(t`This camera is not plugged in any more.`)
  return { copying: mount }
}

const action = createValidatedFormAction()({
  schema: actionArgs,
  handler: async ({ data: { stop, remember, forget, auto, eject, copyFiles, copy, paths } }) => {
    const outputDir = getOutputDir()
    if (stop) {
      if (!stopCameraCopy()) refuse(t`No camera is being copied.`)
      return { stopping: true }
    }
    if (remember) {
      await answerCamera(outputDir, { remember: remember.key, ...remember })
      return { remembered: remember.key }
    }
    if (forget) {
      await answerCamera(outputDir, { forget })
      return { forgotten: forget }
    }
    if (auto) {
      await answerCamera(outputDir, { auto })
      return { auto }
    }
    if (eject) {
      const done = await ejectCamera(eject)
      if (!done.ok) refuse(done.reason)
      return { ejected: eject }
    }
    if (copyFiles) {
      if (copyFiles.paths.length === 0) refuse(t`Nothing is picked to copy.`)
      return copyFrom(copyFiles.mount, new Set(copyFiles.paths))
    }
    if (copy) return copyFrom(copy)
    if (jobsUnderWay('process').length > 0)
      refuse(t`Something is being processed — wait for it to finish.`)
    const manifest = await openBoard(getManifestPath(outputDir))
    const deleted = await deleteFromCameras({ paths: paths ?? [], manifest, outputDir })
    return { deleted, cameras: await listCameras(outputDir) }
  }
})

export { action, actionArgs, loader }
