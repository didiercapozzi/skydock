// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import * as fs from 'node:fs'
import * as path from 'node:path'
import { createTmpDir, jsonResponse, stubFetch } from './fixtures'
import {
  dsmLogin,
  ensureNasSession,
  loadNasSession,
  loginWithSession,
  needsCode,
  refreshStoredSession,
  saveNasSession
} from '../src/nas'
import type { DsmConfig } from '../src/nas'

let tmpDir: string

const dsm = {
  login: vi.fn(async (_config: DsmConfig): Promise<{ sid: string; deviceId?: string }> => ({
    sid: 'new-sid'
  })),
  validate: vi.fn(async () => true)
}
const club = { host: 'https://nas.local', user: 'u', password: 'p' }

beforeEach(() => {
  tmpDir = createTmpDir('skydock-nas-test-')
  dsm.login.mockClear()
  dsm.validate.mockClear()
})

afterEach(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true })
  vi.unstubAllGlobals()
})

describe('the storage session', () => {
  it('is used again while the storage still takes it', async () => {
    await saveNasSession(
      { hostname: 'https://nas.local', username: 'u', sessionId: 'kept' },
      tmpDir
    )
    dsm.validate.mockResolvedValue(true)
    await expect(loginWithSession(club, dsm, tmpDir)).resolves.toBe('kept')
    expect(dsm.login).not.toHaveBeenCalled()
  })

  it('renews itself when the storage stops taking it, without asking for the password', async () => {
    dsm.login.mockResolvedValue({ sid: 'first-sid' })
    await loginWithSession(club, dsm, tmpDir)
    const stored = (await loadNasSession(tmpDir))!

    dsm.validate.mockResolvedValue(false)
    dsm.login.mockResolvedValue({ sid: 'renewed-sid' })
    await expect(refreshStoredSession(stored, tmpDir, dsm.login)).resolves.toBe('renewed-sid')
    expect((await loadNasSession(tmpDir))?.sessionId).toBe('renewed-sid')
  })

  it('is forgotten when the storage’s address changes', async () => {
    await saveNasSession(
      { hostname: 'https://old-nas.local', username: 'u', sessionId: 'old' },
      tmpDir
    )
    dsm.login.mockResolvedValue({ sid: 'new-sid' })
    await expect(
      loginWithSession({ ...club, host: 'https://new-nas.local' }, dsm, tmpDir)
    ).resolves.toBe('new-sid')
    expect((await loadNasSession(tmpDir))?.hostname).toBe('https://new-nas.local')
  })
})

describe('a login that fails', () => {
  it('never shows the password in what it says went wrong', async () => {
    stubFetch(() => new Response('<html>Bad Gateway</html>', { status: 502 }))

    const failed = await dsmLogin({ ...club, password: 'hunter2' }).catch((e: unknown) => String(e))

    expect(failed).toContain('502')
    expect(failed).not.toContain('hunter2')
  })
})

describe('a storage that does not answer', () => {
  it('is asked once, and not waited for a second time to log in again', async () => {
    dsm.validate.mockResolvedValue(false)
    await loginWithSession(club, dsm, tmpDir)
    const heard: string[] = []
    stubFetch((url) => {
      heard.push(url)
      throw new TypeError('fetch failed')
    })

    expect(await ensureNasSession(tmpDir)).toBeNull()
    expect(heard).toHaveLength(1)
  })
})

describe('an account with 2-step verification', () => {
  const guarded = (heard: URLSearchParams[]) =>
    stubFetch((url) => {
      const params = new URL(url).searchParams
      heard.push(params)
      if (params.get('device_id') === 'trusted' || params.get('otp_code') === '123456')
        return jsonResponse({
          success: true,
          data: { sid: 'sid-2fa', ...(params.get('otp_code') ? { did: 'trusted' } : {}) }
        })
      return jsonResponse({
        success: false,
        error: { code: params.get('otp_code') ? 404 : 403, errors: { types: [{ type: 'otp' }] } }
      })
    })

  it('is told apart from a wrong password, so the code can be asked for', async () => {
    guarded([])
    const refused = await dsmLogin(club).catch((e: unknown) => e)
    expect(needsCode(refused)).toBe(true)
  })

  it('logs in with the code and has this machine trusted from then on', async () => {
    const heard: URLSearchParams[] = []
    guarded(heard)
    await expect(dsmLogin({ ...club, otp: '123456' })).resolves.toEqual({
      sid: 'sid-2fa',
      deviceId: 'trusted'
    })
    expect(heard.at(-1)?.get('enable_device_token')).toBe('yes')
  })

  it('keeps the trust, and renews the session later with no code', async () => {
    const heard: URLSearchParams[] = []
    guarded(heard)
    await loginWithSession(
      { ...club, otp: '123456' },
      { login: dsmLogin, validate: async () => false },
      tmpDir
    )
    expect((await loadNasSession(tmpDir))?.deviceId).toBe('trusted')

    await expect(refreshStoredSession((await loadNasSession(tmpDir))!, tmpDir)).resolves.toBe(
      'sid-2fa'
    )
    expect(heard.at(-1)?.get('otp_code')).toBeNull()
    expect(heard.at(-1)?.get('device_id')).toBe('trusted')
  })

  it('loses none of the chosen folders on the way', async () => {
    await saveNasSession(
      {
        ...{ hostname: club.host, username: club.user, sessionId: 'old' },
        backupFolder: '/Backup'
      },
      tmpDir
    )
    guarded([])
    const noValid = { login: dsmLogin, validate: async () => false }
    await expect(loginWithSession(club, noValid, tmpDir)).rejects.toSatisfy(needsCode)
    await loginWithSession({ ...club, otp: '123456' }, noValid, tmpDir)
    expect((await loadNasSession(tmpDir))?.backupFolder).toBe('/Backup')
  })
})

describe('the session between uploads', () => {
  it('is the one the storage still accepts', async () => {
    await saveNasSession(
      { hostname: 'https://nas.local', username: 'u', sessionId: 'live' },
      tmpDir
    )
    stubFetch(() => jsonResponse({ success: true, data: { shares: [] } }))
    const session = await ensureNasSession(tmpDir)
    expect(session?.sessionId).toBe('live')
  })

  it('is gone once the storage refuses it and nothing can renew it', async () => {
    await saveNasSession(
      { hostname: 'https://nas.local', username: 'u', sessionId: 'dead' },
      tmpDir
    )
    stubFetch(() => jsonResponse({ success: false, error: { code: 119 } }))
    await expect(ensureNasSession(tmpDir)).resolves.toBeNull()
  })
})

describe('where the connection is kept', () => {
  const env = { output: process.env.SKYDOCK_OUTPUT_DIR, config: process.env.SKYDOCK_CONFIG_DIR }
  const restore = (key: 'SKYDOCK_OUTPUT_DIR' | 'SKYDOCK_CONFIG_DIR', value: string | undefined) => {
    if (value === undefined) delete process.env[key]
    else process.env[key] = value
  }
  let output: string
  let config: string

  beforeEach(() => {
    output = path.join(tmpDir, 'output')
    config = path.join(tmpDir, 'config')
    process.env.SKYDOCK_OUTPUT_DIR = output
    process.env.SKYDOCK_CONFIG_DIR = config
  })

  afterEach(() => {
    restore('SKYDOCK_OUTPUT_DIR', env.output)
    restore('SKYDOCK_CONFIG_DIR', env.config)
  })

  it('the storage connection is kept apart from the work', async () => {
    await saveNasSession({ hostname: 'https://nas.local', username: 'u', sessionId: 'sid' })
    expect(fs.existsSync(path.join(config, 'nas.json'))).toBe(true)
    expect(fs.existsSync(output)).toBe(false)
  })

  it('takes over a connection kept with the work, without connecting again', async () => {
    const legacy = path.join(output, '.status', 'nas.json')
    fs.mkdirSync(path.dirname(legacy), { recursive: true })
    fs.writeFileSync(
      legacy,
      JSON.stringify({ hostname: 'https://nas.local', username: 'u', sessionId: 'old' })
    )

    expect((await loadNasSession())?.sessionId).toBe('old')
    expect(fs.existsSync(path.join(config, 'nas.json'))).toBe(true)
    expect(fs.existsSync(legacy)).toBe(false)
  })

  it.skipIf(process.platform === 'win32')('only its owner can read the connection', async () => {
    await saveNasSession({ hostname: 'https://nas.local', username: 'u', sessionId: 'sid' })
    expect(fs.statSync(path.join(config, 'nas.json')).mode & 0o777).toBe(0o600)
  })
})
