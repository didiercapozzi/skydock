import {
  ensureNasSession,
  getManifestPath,
  getOutputDir,
  listRemoteFiles,
  loadManifestAsync
} from '@skydock/scripts'
import type { Route } from './+types/api.remote-files'

const loader = async (_args: Route.LoaderArgs) => {
  const session = await ensureNasSession()
  if (!session) return Response.json({ ok: false as const, reason: 'not-connected' })

  const manifest = await loadManifestAsync(getManifestPath(getOutputDir()))
  if (!manifest) return Response.json({ ok: false as const, reason: 'no-manifest' })

  return Response.json({ ok: true as const, ...(await listRemoteFiles(manifest, session)) })
}

export { loader }
