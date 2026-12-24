import { t } from '@lingui/core/macro'
import { useEffect, useEffectEvent, useState } from 'react'
import { storageLookSchema } from '@skydock/scripts/client'
import type { StorageLook } from '@skydock/scripts'
import { refusalSchema } from '../../../packages/ui/forms'
import type { Refusal } from '../../../packages/ui/forms'
import { routingEngine, useSafeFetcher } from '../helpers/routing'

const connectionSchema = storageLookSchema.shape.nas.unwrap()

const useNas = ({ nas, remote }: StorageLook, hearStorage: (seen: StorageLook) => void) => {
  const [checking, setChecking] = useState(false)
  const connection = useSafeFetcher('/api/nas')

  const read = async (url: '/api/nas' | '/api/remote-files' | '/api/storage-look') => {
    const answer = await routingEngine.loader({ url }).catch(() => null)
    const seen = storageLookSchema.safeParse(answer).data ?? {}
    hearStorage(seen)
    return seen
  }
  const change = async (
    asked: Parameters<typeof connection.submit>[0]
  ): Promise<Refusal | null> => {
    const answer = await connection.submit(asked)
    const changed = connectionSchema.safeParse(answer).data
    if (!changed)
      return (
        refusalSchema.safeParse(answer).data ?? {
          success: false,
          globalErrors: [t`Request failed`]
        }
      )
    hearStorage({ nas: changed })
    if (changed.connected) void read('/api/storage-look')
    return null
  }
  const checkRemote = async () => {
    if (checking) return
    setChecking(true)
    await read('/api/remote-files')
    setChecking(false)
  }

  const whenOpened = useEffectEvent(async () => {
    if (nas === undefined && (await read('/api/nas')).nas?.connected)
      await read('/api/storage-look')
  })
  useEffect(() => void whenOpened(), [])

  return {
    asked: nas !== undefined,
    connected: nas?.connected ?? false,
    host: nas?.hostname ?? null,
    user: nas?.username ?? null,
    connect: (login: { host: string; user: string; password: string; otp: string }) =>
      change({ intent: 'connect', ...login }),
    disconnect: () => change({ intent: 'disconnect' }),
    checkedAt: remote?.at ?? null,
    checking,
    checkRemote
  }
}

export { useNas }
