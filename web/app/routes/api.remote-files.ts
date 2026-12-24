import {
  ensureNasSession,
  getManifestPath,
  getOutputDir,
  listRemoteFiles,
  loadManifestAsync
} from '@skydock/scripts'
import type { StorageLook } from '@skydock/scripts'
import { connectionOf } from '../../../packages/skydock-scripts/src/storageLook'

const loader = async () => {
  const session = await ensureNasSession()
  const manifest = session && (await loadManifestAsync(getManifestPath(getOutputDir())))
  return Response.json({
    nas: connectionOf(session),
    remote: manifest ? await listRemoteFiles(manifest, session) : undefined
  } satisfies StorageLook)
}

export { loader }
