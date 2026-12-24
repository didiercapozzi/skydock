import { t } from '@lingui/core/macro'
import {
  clearNasSession,
  dsmCreateFolder,
  dsmListFolder,
  dsmLogout,
  ensureNasSession,
  loadNasSession,
  loginWithSession,
  messageOf,
  needsCode
} from '@skydock/scripts'
import { z } from 'zod'
import { connectionOf } from '../../../packages/skydock-scripts/src/storageLook'
import { createValidatedFormAction, refuse } from '../../../packages/ui/forms/server'

const actionArgs = z.object({
  intent: z.enum(['connect', 'disconnect', 'list-folder', 'create-folder']),
  host: z.string().optional(),
  user: z.string().optional(),
  password: z.string().optional(),
  otp: z.string().optional(),
  path: z.string().optional(),
  name: z.string().optional()
})

const loader = async () => Response.json({ nas: connectionOf(await ensureNasSession()) })

const connected = async () =>
  (await ensureNasSession()) ??
  refuse((await loadNasSession()) ? t`Session expired. Please reconnect.` : t`Not connected.`)

const action = createValidatedFormAction()({
  schema: actionArgs,
  handler: async ({ data: { intent, host, user, password, otp, path, name } }) => {
    if (intent === 'connect') {
      if (!host || !user || !password) refuse(t`Host, username, and password are required.`)
      await loginWithSession({ host, user, password, otp }).catch((e) =>
        needsCode(e)
          ? refuse(
              otp
                ? t`That code was not accepted — enter the one your authenticator app shows now.`
                : t`This account uses 2-step verification — enter the 6-digit code from your authenticator app.`,
              'otp'
            )
          : refuse(messageOf(e))
      )
      return { connected: true, hostname: host, username: user }
    }

    if (intent === 'disconnect') {
      const session = await loadNasSession()
      if (session) await dsmLogout(session.hostname, session.sessionId)
      await clearNasSession()
      return { connected: false }
    }

    const { hostname, sessionId } = await connected()
    if (intent === 'create-folder') {
      if (!path || !name) refuse(t`Folder path and name are required.`)
      await dsmCreateFolder(hostname, sessionId, path, name)
    }
    return { folders: await dsmListFolder(hostname, sessionId, path || '/') }
  }
})

export { action, actionArgs, loader }
