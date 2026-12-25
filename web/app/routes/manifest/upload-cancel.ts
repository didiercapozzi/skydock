import { t } from '@lingui/core/macro'
import { cancelUploading, whenUploaded } from '@skydock/scripts'
import { refuse } from './change'
import type { Intent } from './change'

/* Stops what is being uploaded, at any moment, and answers once it has stopped: nothing of it is
   recorded, and what was already sent is found again by the next upload. */
const cancelUpload: Intent = async () => {
  if (!cancelUploading()) refuse(t`Nothing is being uploaded.`)
  await whenUploaded()
  return { uploadCancelled: true }
}

export { cancelUpload }
