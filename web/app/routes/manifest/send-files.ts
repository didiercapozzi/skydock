import { planOf } from '@skydock/scripts'
import { filesAmong } from '../../../../packages/skydock-scripts/src/boardFiles'
import { uploadFiles } from '../../../../packages/skydock-scripts/src/uploadItems'
import { connectFirst, refuse } from './change'
import type { Intent } from './change'
import { reportedUpload } from './progress'

/* Picked files go up as the plan says, the way a montage does, and leave nothing on the board but the
   transfers panel's line (RULES, Sending picked files). */
const sendFilesIntent: Intent = async ({ data, manifest, outputDir }) => {
  const picked = new Set(data.fileIds)
  if (picked.size === 0) refuse('Pick the files to send first.')
  const files = filesAmong(manifest, picked)
  if (files.length === 0) refuse('Those files are not on the board any more.')
  const session = await connectFirst()
  const name = data.name?.trim() || 'files'
  return reportedUpload(
    { key: `files:${name}`, label: name, groupIds: [], outputDir },
    async (report) => {
      const { uploaded, skipped, originsProblem } = await uploadFiles({
        outputDir,
        manifest,
        files,
        name,
        session,
        plan: planOf(data.plan),
        ...report.hears
      })
      report.done()
      return { uploaded, skipped, storageProblem: originsProblem }
    }
  )
}

export { sendFilesIntent }
