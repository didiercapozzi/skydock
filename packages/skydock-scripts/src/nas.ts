import * as crypto from 'node:crypto'
import { chmod, copyFile, mkdir, readFile, rm } from 'node:fs/promises'
import * as path from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { z } from 'zod'
import { pathExists, writeJsonAtomic } from './lib/fs'
import { jsonText } from './lib/json'
import { messageOf } from './lib/words'
import { getConfigDir, getStatusDir } from './utils'
import { stopIfUploadCancelled, stopSignal, UploadCancelled } from './uploading'

const nasSessionSchema = z.object({
  hostname: z.string(),
  username: z.string(),
  sessionId: z.string(),
  backupFolder: z.string().optional(),
  encPasswd: z.string().optional(),
  deviceId: z.string().optional(),
  listsDir: z.string().optional()
})
type NasSession = z.infer<typeof nasSessionSchema>

type DsmConfig = { host: string; user: string; password: string; otp?: string; deviceId?: string }

const dsmResponseSchema = z.looseObject({
  success: z.boolean(),
  data: z.record(z.string(), z.unknown()).optional(),
  error: z.looseObject({ code: z.number() }).optional()
})

const loginSchema = z.object({ sid: z.string(), did: z.string().optional() })

const sharesSchema = z.object({
  shares: z.array(z.object({ name: z.string(), path: z.string() })).default([])
})

const listingSchema = z.object({
  files: z
    .array(
      z.object({
        name: z.string(),
        path: z.string(),
        isdir: z.boolean().optional(),
        size: z.number().optional(),
        additional: z
          .object({
            size: z.number().optional(),
            time: z.object({ mtime: z.number().optional() }).optional()
          })
          .optional()
      })
    )
    .default([])
})

const taskSchema = z.object({ taskid: z.string() })

const taskStatusSchema = z.object({ finished: z.boolean().optional(), md5: z.string().optional() })

const shareLinkSchema = z.object({
  id: z.string().optional(),
  url: z.string().optional(),
  path: z.string().optional(),
  status: z.string().optional()
})

const shareLinksSchema = z.object({
  links: z.array(shareLinkSchema).default([]),
  total: z.number().optional()
})

type ShareLink = z.infer<typeof shareLinkSchema>

const OWNER_ONLY = 0o600

const normalizeHost = (host: string) => host.replace(/\/+$/, '')

const dsmRequestUrl = (host: string, params: Record<string, string>) =>
  new URL(`${normalizeHost(host)}/webapi/entry.cgi?${new URLSearchParams(params)}`)

const PATIENCE_MS = 15_000

const dsmFetch = async (host: string, params: Record<string, string>) => {
  stopIfUploadCancelled()
  const stop = stopSignal()
  const late = AbortSignal.timeout(PATIENCE_MS)
  try {
    const res = await fetch(dsmRequestUrl(host, params).toString(), {
      signal: AbortSignal.any(stop ? [late, stop] : [late])
    })
    const answer = jsonText.pipe(dsmResponseSchema).safeParse(await res.text())
    if (answer.success) return answer.data
    throw new Error(`${normalizeHost(host)} does not answer as a storage does (${res.status}).`)
  } catch (e) {
    if (stop?.aborted) throw new UploadCancelled()
    if (late.aborted)
      throw new Error(`The storage did not answer within ${PATIENCE_MS / 1000} seconds.`)
    throw e
  }
}

const unlessStopped =
  <T>(otherwise: T) =>
  (e: unknown) => {
    if (e instanceof UploadCancelled) throw e
    return otherwise
  }

const LOGIN_ERRORS: Record<number, string> = {
  100: 'Unknown error',
  101: 'No parameter of API, method or version',
  102: 'API does not exist',
  103: 'Method does not exist',
  104: 'This API version is not supported',
  105: 'Insufficient user privilege',
  106: 'Connection time out',
  107: 'Multiple login detected',
  400: 'No such account or incorrect password',
  401: 'Account disabled',
  402: 'Permission denied',
  403: 'One time password not specified',
  404: 'One time password authenticate failed',
  406: 'OTP code enforced',
  407: 'Max Tries (if auto blocking is enabled)',
  408: 'Password expired cannot login',
  409: 'Password must be changed',
  410: 'Permission denied',
  411: 'Account locked',
  412: 'Account expired'
}

class DsmLoginError extends Error {
  constructor(readonly code: number) {
    super(`DSM login failed: ${LOGIN_ERRORS[code] ?? `DSM error ${code}`}`)
  }
}

const refusedWith = (e: unknown, codes: number[]) =>
  e instanceof DsmLoginError && codes.includes(e.code)

const needsCode = (e: unknown) => refusedWith(e, [403, 404, 406])

const loginAs = async ({ host, user, password, otp, deviceId }: DsmConfig, version: string) => {
  const body = await dsmFetch(host, {
    api: 'SYNO.API.Auth',
    method: 'login',
    version,
    session: 'FileStation',
    format: 'sid',
    account: user,
    passwd: password,
    ...(otp ? { otp_code: otp, enable_device_token: 'yes', device_name: 'SkyDock' } : {}),
    ...(deviceId ? { device_id: deviceId } : {})
  })
  const made = body.success ? loginSchema.safeParse(body.data).data : undefined
  if (!made) throw new DsmLoginError(body.error?.code ?? 100)
  return { sid: made.sid, deviceId: made.did }
}

const dsmLogin = async (config: DsmConfig) => {
  for (const version of ['7', '6'])
    try {
      return await loginAs(config, version)
    } catch (e) {
      if (!refusedWith(e, [102, 103, 104, 400])) throw e
    }
  return loginAs(config, '3')
}

const dsmLogout = (host: string, sid: string) =>
  dsmFetch(host, {
    api: 'SYNO.API.Auth',
    method: 'logout',
    version: '6',
    session: 'FileStation',
    _sid: sid
  }).catch(() => undefined)

const listShares = (host: string, sid: string) =>
  dsmFetch(host, {
    api: 'SYNO.FileStation.List',
    method: 'list_share',
    version: '2',
    _sid: sid
  })

const dsmValidateSession = (host: string, sid: string) =>
  listShares(host, sid).then(
    ({ success }) => success,
    () => false
  )

const normalizeNasPath = (input: string) => {
  const trimmed = input.trim()
  if (trimmed === '' || trimmed === '/') return '/'
  const withSlash = trimmed.startsWith('/') ? trimmed : `/${trimmed}`
  return withSlash.replace(/\/+/g, '/').replace(/\/+$/, '') || '/'
}

class StorageUnreadable extends Error {}

const NO_SUCH_PATH = 408

const listNas = async (host: string, sid: string, folder: string, filetype: 'dir' | 'file') => {
  const at = normalizeNasPath(folder)
  const body = await dsmFetch(host, {
    api: 'SYNO.FileStation.List',
    version: '2',
    method: 'list',
    folder_path: at,
    sort_by: 'name',
    filetype,
    ...(filetype === 'file' ? { additional: '["size","time"]' } : {}),
    _sid: sid
  }).catch((e: unknown) => {
    throw new StorageUnreadable(`The storage did not answer for ${at}: ${messageOf(e)}`)
  })
  if (!body.success) {
    if (filetype === 'file' && body.error?.code === NO_SUCH_PATH) return []
    throw new StorageUnreadable(
      `The storage would not list ${at}${body.error ? ` (DSM error ${body.error.code})` : ''}.`
    )
  }
  const listed = listingSchema.safeParse(body.data)
  if (!listed.success) throw new StorageUnreadable(`The storage's listing of ${at} made no sense.`)
  return listed.data.files.map((file) => ({ ...file, path: normalizeNasPath(file.path) }))
}

const listNasFolder = async (host: string, sid: string, folder: string) =>
  (await listNas(host, sid, folder, 'dir')).filter(({ isdir }) => isdir)

const listNasFiles = async (host: string, sid: string, folder: string) =>
  (await listNas(host, sid, folder, 'file'))
    .filter(({ isdir }) => !isdir)
    .map(({ name, path, size, additional }) => ({
      name,
      path,
      size: additional?.size ?? size ?? null,
      mtime: additional?.time?.mtime ?? null
    }))

const listNasShares = async (host: string, sid: string) => {
  const shares = sharesSchema.safeParse((await listShares(host, sid)).data)
  if (!shares.success) throw new StorageUnreadable('The storage would not list its shares.')
  return shares.data.shares
}

const dsmListFolder = async (host: string, sid: string, folder: string) =>
  (normalizeNasPath(folder) === '/'
    ? await listNasShares(host, sid)
    : await listNasFolder(host, sid, folder)
  ).map(({ name, path }) => ({ path: normalizeNasPath(path), name, is_dir: true }))

const dsmCreateFolder = async (host: string, sid: string, folder: string, name: string) => {
  const parent = normalizeNasPath(folder)
  const called = name.trim()
  if (!called) throw new Error('Folder name is required')
  if (called.includes('/')) throw new Error('Folder name must not contain "/"')
  const body = await dsmFetch(host, {
    api: 'SYNO.FileStation.CreateFolder',
    version: '2',
    method: 'create',
    folder_path: parent,
    name: called,
    _sid: sid
  })
  if (!body.success)
    throw new Error(`Create folder failed for ${parent}/${called}: ${JSON.stringify(body)}`)
}

const TASK_POLL_MS = 500
const TASK_PATIENCE_MS = 5 * 60 * 1000

const runTask = async (
  host: string,
  sid: string,
  { api, version, ...start }: { api: string; version: string } & Record<string, string>
) => {
  const ask = (params: Record<string, string>) =>
    dsmFetch(host, { api, version, _sid: sid, ...params })
  const begun = await ask({ method: 'start', ...start })
  if (!begun.success) return null
  const task = taskSchema.safeParse(begun.data).data
  if (!task) return {}
  const until = Date.now() + TASK_PATIENCE_MS
  for (;;) {
    const body = await ask({ method: 'status', taskid: `"${task.taskid}"` })
    const status = body.success ? taskStatusSchema.safeParse(body.data).data : undefined
    if (status?.finished) return status
    if (!status || Date.now() > until) return null
    await sleep(TASK_POLL_MS)
  }
}

const dsmFileMd5 = (host: string, sid: string, filePath: string) =>
  runTask(host, sid, {
    api: 'SYNO.FileStation.MD5',
    version: '2',
    file_path: normalizeNasPath(filePath)
  }).then((status) => status?.md5 ?? null, unlessStopped(null))

const dsmCopyMove = (
  host: string,
  sid: string,
  filePath: string,
  toFolder: string,
  { keepSource = false } = {}
) =>
  runTask(host, sid, {
    api: 'SYNO.FileStation.CopyMove',
    version: '3',
    path: JSON.stringify([normalizeNasPath(filePath)]),
    dest_folder_path: JSON.stringify([normalizeNasPath(toFolder)]),
    remove_src: String(!keepSource),
    overwrite: 'false',
    create_parents: 'true'
  }).then((status) => status !== null, unlessStopped(false))

const dsmRenameFile = (host: string, sid: string, filePath: string, name: string) =>
  dsmFetch(host, {
    api: 'SYNO.FileStation.Rename',
    version: '2',
    method: 'rename',
    path: normalizeNasPath(filePath),
    name,
    _sid: sid
  }).then(({ success }) => success, unlessStopped(false))

const absoluteShareUrl = (host: string, url: string) =>
  /^https?:\/\//.test(url) ? url : `${normalizeHost(host)}${url.startsWith('/') ? url : `/${url}`}`

const createShareLink = async (host: string, sid: string, remotePath: string) => {
  const body = await dsmFetch(host, {
    api: 'SYNO.FileStation.Sharing',
    method: 'create',
    version: '2',
    path: remotePath,
    _sid: sid
  })
  if (!body.success) throw new Error(`Share failed for ${remotePath}: ${JSON.stringify(body)}`)
  const url = shareLinksSchema.safeParse(body.data).data?.links[0]?.url
  if (!url) throw new Error(`Share returned no link for ${remotePath}`)
  return absoluteShareUrl(host, url)
}

const SHARE_PAGE_SIZE = 1000

const listShareLinks = async (host: string, sid: string) => {
  const links: ShareLink[] = []
  for (;;) {
    const body = await dsmFetch(host, {
      api: 'SYNO.FileStation.Sharing',
      method: 'list',
      version: '1',
      offset: String(links.length),
      limit: String(SHARE_PAGE_SIZE),
      _sid: sid
    })
    if (!body.success) throw new StorageUnreadable('The storage would not list its share links.')
    const page = shareLinksSchema.safeParse(body.data).data
    if (!page) throw new StorageUnreadable('The storage’s list of share links made no sense.')
    links.push(...page.links)
    if (page.links.length === 0 || links.length >= (page.total ?? 0)) return links
  }
}

const liveShareLinks = (host: string, links: ShareLink[]) => {
  const byPath = new Map<string, { id: string | null; url: string }>()
  for (const { id = null, url, path: at, status = 'valid' } of links) {
    if (status !== 'valid' || !url || at === undefined) continue
    const where = normalizeNasPath(at)
    if (!byPath.has(where)) byPath.set(where, { id, url: absoluteShareUrl(host, url) })
  }
  return byPath
}

const shareLinkFor = (host: string, sid: string, remotePath: string) =>
  listShareLinks(host, sid).then(
    (links) => liveShareLinks(host, links).get(normalizeNasPath(remotePath)) ?? null,
    unlessStopped(null)
  )

const removeShareLink = async (host: string, sid: string, id: string) =>
  (
    await dsmFetch(host, {
      api: 'SYNO.FileStation.Sharing',
      method: 'delete',
      version: '1',
      id,
      _sid: sid
    })
  ).success

const ensureShareLink = async (host: string, sid: string, remotePath: string) =>
  (await shareLinkFor(host, sid, remotePath))?.url ?? createShareLink(host, sid, remotePath)

const setShareLink = async (
  { hostname: host, sessionId: sid }: NasSession,
  remotePath: string,
  make: boolean
) => {
  if (make) return ensureShareLink(host, sid, remotePath)
  const links = liveShareLinks(host, await listShareLinks(host, sid))
  const link = links.get(normalizeNasPath(remotePath))
  if (!link) return
  if (!link.id) throw new Error('The storage did not say which link that is.')
  if (!(await removeShareLink(host, sid, link.id)))
    throw new Error('The storage would not take that link away.')
}

const localKey = (host: string, user: string) =>
  new Promise<Buffer>((resolve, reject) =>
    crypto.scrypt(`${host}:${user}:skydock-v1`, 'skydock-salt', 32, (error, key) =>
      error ? reject(error) : resolve(key)
    )
  )

const encryptPassword = async (host: string, user: string, plain: string) => {
  const iv = crypto.randomBytes(12)
  const cipher = crypto.createCipheriv('aes-256-gcm', await localKey(host, user), iv)
  const enc = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()])
  return `local:${[iv, enc, cipher.getAuthTag()].map((part) => part.toString('base64')).join(':')}`
}

const decryptPassword = async (host: string, user: string, stored: string) => {
  const parts = stored.replace(/^local:/, '').split(':')
  const [iv, enc, tag] = parts.map((part) => Buffer.from(part, 'base64'))
  if (!iv || !enc || !tag) throw new Error('The password kept for the storage cannot be read.')
  const decipher = crypto.createDecipheriv('aes-256-gcm', await localKey(host, user), iv)
  decipher.setAuthTag(tag)
  return Buffer.concat([decipher.update(enc), decipher.final()]).toString('utf8')
}

const nasPath = (configDir = getConfigDir()) => path.join(configDir, 'nas.json')

const adoptLegacySession = async () => {
  const legacy = path.join(getStatusDir(), 'nas.json')
  const target = nasPath()
  if ((await pathExists(target)) || !(await pathExists(legacy))) return
  await mkdir(path.dirname(target), { recursive: true })
  await copyFile(legacy, target)
  await chmod(target, OWNER_ONLY)
  await rm(legacy)
}

const loadNasSession = async (configDir?: string) => {
  try {
    if (!configDir) await adoptLegacySession()
    return jsonText.pipe(nasSessionSchema).parse(await readFile(nasPath(configDir), 'utf-8'))
  } catch {
    return null
  }
}

const saveNasSession = async (session: NasSession, configDir?: string) => {
  const target = nasPath(configDir)
  await mkdir(path.dirname(target), { recursive: true })
  await writeJsonAtomic(target, session)
  await chmod(target, OWNER_ONLY)
}

const clearNasSession = (configDir?: string) => rm(nasPath(configDir), { force: true })

type DsmAuth = {
  login: (config: DsmConfig) => Promise<{ sid: string; deviceId?: string }>
  validate: (host: string, sid: string) => Promise<boolean>
}

const refreshStoredSession = async (
  stored: NasSession,
  configDir?: string,
  login: DsmAuth['login'] = dsmLogin
) => {
  const { hostname: host, username: user, encPasswd, deviceId } = stored
  if (!encPasswd) throw new Error('No password is kept for the storage.')
  const password = await decryptPassword(host, user, encPasswd)
  const made = await login({ host, user, password, deviceId })
  await saveNasSession(
    { ...stored, sessionId: made.sid, deviceId: made.deviceId ?? deviceId },
    configDir
  )
  return made.sid
}

const ensureNasSession = async (configDir?: string) => {
  const stored = await loadNasSession(configDir)
  if (!stored || (await dsmValidateSession(stored.hostname, stored.sessionId))) return stored
  const sessionId = await refreshStoredSession(stored, configDir).catch(() => null)
  return sessionId === null ? null : { ...stored, sessionId }
}

const loginWithSession = async (
  { host, user, password, otp }: DsmConfig,
  { login, validate }: DsmAuth = { login: dsmLogin, validate: dsmValidateSession },
  configDir?: string
) => {
  const stored = await loadNasSession(configDir)
  const known = stored?.hostname === host && stored.username === user ? stored : undefined
  if (known && (await validate(host, known.sessionId))) return known.sessionId
  const { sid, deviceId } = await login({ host, user, password, otp, deviceId: known?.deviceId })
  await saveNasSession(
    {
      ...known,
      hostname: host,
      username: user,
      sessionId: sid,
      encPasswd: await encryptPassword(host, user, password),
      deviceId: deviceId ?? known?.deviceId
    },
    configDir
  )
  return sid
}

export {
  clearNasSession,
  createShareLink,
  dsmCopyMove,
  dsmCreateFolder,
  dsmFileMd5,
  dsmListFolder,
  dsmLogin,
  dsmLogout,
  dsmRenameFile,
  dsmRequestUrl,
  dsmResponseSchema,
  dsmValidateSession,
  ensureNasSession,
  ensureShareLink,
  listNasFiles,
  listNasFolder,
  listShareLinks,
  liveShareLinks,
  loadNasSession,
  loginWithSession,
  needsCode,
  normalizeNasPath,
  refreshStoredSession,
  removeShareLink,
  saveNasSession,
  setShareLink,
  shareLinkFor,
  StorageUnreadable
}
export type { DsmConfig, NasSession }
