import { getManifestPath, runUpload, tellBoard, UploadCancelled } from '@skydock/scripts'

const reportedUpload = async <T>(
  about: Omit<Parameters<typeof runUpload>[0], 'outputDir'> & { outputDir: string },
  send: Parameters<typeof runUpload<T>>[1]
) => {
  try {
    return await runUpload(about, send)
  } catch (e) {
    if (e instanceof UploadCancelled) return null
    throw e
  } finally {
    await tellBoard(getManifestPath(about.outputDir))
  }
}

export { reportedUpload }
