import { fileStatus, lastSegment } from '@skydock/scripts/client'
import type { ManifestFile, OutputFact, RemoteListing } from '@skydock/scripts'

const fileFacts = ({
  outputs,
  remote
}: {
  outputs: Record<string, OutputFact>
  remote: RemoteListing | null
}) => {
  const statusContext = (file: ManifestFile) => ({
    output: outputs[file.id],
    remote
  })
  const statusOf = (file: ManifestFile) => fileStatus(file, statusContext(file))
  const deliveredName = (file: ManifestFile) =>
    file.processed && statusOf(file) !== 'local' ? lastSegment(file.processed.path) : null
  return { statusContext, statusOf, deliveredName }
}

export { fileFacts }
