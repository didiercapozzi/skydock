import { inJob, jobsUnderWay, stopJobs, whenEnded } from './live'
import type { Job, RunningJob } from './live'
import { stoppable } from './tools'

class UploadCancelled extends Error {
  override name = 'AbortError'
  constructor() {
    super(
      'Upload cancelled — nothing was recorded; what was already sent is found again next time.'
    )
  }
}

const isUpload = ({ type }: Job) => type === 'upload'

const uploadingNow = () => jobsUnderWay('upload')[0] ?? null

const whenUploaded = () => whenEnded(isUpload)

const cancelUploading = () => stopJobs(isUpload)

const stopSignal = () => stoppable().getStore()

const stopIfUploadCancelled = () => {
  if (stopSignal()?.aborted) throw new UploadCancelled()
}

const runUpload = async <T>(
  {
    label,
    groupIds = [],
    destinations = [],
    outputDir
  }: { label: string; groupIds?: string[]; destinations?: string[]; outputDir?: string },
  work: (sending: RunningJob) => Promise<T>
) => {
  const going = uploadingNow()
  if (going) throw new Error(`Already uploading ${going.label} — wait for it, or cancel it, first.`)
  return inJob(
    {
      type: 'upload',
      label,
      record: { kind: 'upload', outputDir },
      scope: { groupIds, destinations }
    },
    async (sending) => {
      try {
        return await work(sending)
      } catch (e) {
        throw sending.signal.aborted ? new UploadCancelled() : e
      }
    }
  )
}

export {
  cancelUploading,
  runUpload,
  stopIfUploadCancelled,
  stopSignal,
  UploadCancelled,
  uploadingNow,
  whenUploaded
}
