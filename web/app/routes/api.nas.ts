import {
  clearNasSession,
  dsmCreateFolder,
  dsmListFolder,
  dsmLogin,
  dsmLogout,
  dsmValidateSession,
  ensureNasSession,
  loadNasSession,
  loginWithSession,
  messageOf,
  needsCode
} from '@skydock/scripts'
import { z } from 'zod'
import { createValidatedFormAction, refuse } from '../../../packages/ui/forms/server'

const actionArgs = z.object({
  intent: z.enum(['status', 'connect', 'disconnect', 'list-folder', 'create-folder']),
  host: z.string().optional(),
  user: z.string().optional(),
  password: z.string().optional(),
  otp: z.string().optional(),
  path: z.string().optional(),
  name: z.string().optional()
})

const connected = async () =>
  (await ensureNasSession()) ??
  refuse((await loadNasSession()) ? 'Session expired. Please reconnect.' : 'Not connected.')

const action = createValidatedFormAction()({
  schema: actionArgs,
  handler: async ({ data: { intent, host, user, password, otp, path, name } }) => {
    if (intent === 'status') {
      const session = await ensureNasSession()
      if (session)
        return { connected: true, hostname: session.hostname, username: session.username }
      const needsRelogin = Boolean((await loadNasSession())?.encPasswd)
      return { connected: false, ...(needsRelogin ? { needsRelogin } : {}) }
    }

    if (intent === 'connect') {
      if (!host || !user || !password) refuse('Host, username, and password are required.')
      await loginWithSession(
        { host, user, password, otp: otp || undefined },
        { login: dsmLogin, validate: dsmValidateSession }
      ).catch((e) =>
        needsCode(e)
          ? refuse(
              otp
                ? 'That code was not accepted — enter the one your authenticator app shows now.'
                : 'This account uses 2-step verification — enter the 6-digit code from your authenticator app.',
              'otp'
            )
          : refuse(messageOf(e))
      )
      return { connected: true, hostname: host, username: user }
    }

    if (intent === 'disconnect') {
      const session = await loadNasSession()
      if (session) await dsmLogout(session.hostname, session.sessionId).catch(() => undefined)
      await clearNasSession()
      return { connected: false }
    }

    const { hostname, sessionId } = await connected()
    if (intent === 'create-folder') {
      if (!path || !name) refuse('Folder path and name are required.')
      await dsmCreateFolder(hostname, sessionId, path, name)
    }
    return { folders: await dsmListFolder(hostname, sessionId, path || '/') }
  }
})

export { action, actionArgs }
