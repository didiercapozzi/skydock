import { t } from '@lingui/core/macro'
import {
  ensureNasSession,
  getManifestPath,
  getOutputDir,
  loadManifestAsync
} from '@skydock/scripts'
import { openStorageFile, withinStorage } from '../../../packages/skydock-scripts/src/storageFolder'
import type { Route } from './+types/api.storage-file.$'

const PASSED_ON = ['content-type', 'content-length', 'content-range', 'accept-ranges']

const loader = async ({ params, request }: Route.LoaderArgs) => {
  const filePath = `/${params['*'] ?? ''}`
  const session = await ensureNasSession()
  if (!session) return new Response(t`The storage is not connected.`, { status: 503 })
  const manifest = await loadManifestAsync(getManifestPath(getOutputDir()))
  if (!manifest || !withinStorage(manifest, session, filePath))
    return new Response(t`Not a file SkyDock keeps on the storage.`, { status: 403 })

  const answer = await openStorageFile(session, filePath, request.headers.get('range'))
  if (!answer.ok && answer.status !== 206)
    return new Response(t`The storage does not have that file.`, { status: 404 })
  const headers = new Headers({ 'Accept-Ranges': 'bytes' })
  for (const name of PASSED_ON) {
    const value = answer.headers.get(name)
    if (value) headers.set(name, value)
  }
  return new Response(answer.body, { status: answer.status, headers })
}

export { loader }
