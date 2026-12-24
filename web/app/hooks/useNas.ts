import { t } from '@lingui/core/macro'
import { useEffect, useEffectEvent } from 'react'
import { remoteListingSchema, storageLookSchema } from '@skydock/scripts/client'
import type { StorageLook } from '@skydock/scripts'
import { refusalSchema } from '../../../packages/ui/forms'
import type { Refusal } from '../../../packages/ui/forms'
import { useSafeFetcher } from '../helpers/routing'

const connectionSchema = storageLookSchema.shape.nas.unwrap()

const useNas = (
  { nas, remote }: StorageLook,
  hearStorage: (seen: StorageLook) => void,
  firstLook?: Promise<StorageLook>
) => {
  const connections = useSafeFetcher('/api/nas')
  const checks = useSafeFetcher('/api/remote-files')
  const looks = useSafeFetcher('/api/storage-look')

  const ask = async (asked: Parameters<typeof connections.submit>[0]): Promise<Refusal | null> => {
    const answer = await connections.submit(asked)
    const connection = connectionSchema.safeParse(answer).data
    if (!connection)
      return (
        refusalSchema.safeParse(answer).data ?? {
          success: false,
          globalErrors: [t`Request failed`]
        }
      )
    hearStorage({ nas: connection })
    return null
  }
  const checkRemote = async () => {
    const listing = remoteListingSchema.safeParse(await checks.load()).data
    if (listing) hearStorage({ remote: listing })
  }

  const hearFirst = useEffectEvent(async (seen: StorageLook) =>
    hearStorage(seen.nas ? seen : (storageLookSchema.safeParse(await looks.load()).data ?? {}))
  )
  useEffect(() => {
    let current = true
    void Promise.resolve(firstLook).then((seen) => {
      if (current && seen) void hearFirst(seen)
    })
    return () => {
      current = false
    }
  }, [firstLook])

  return {
    asked: nas !== undefined,
    connected: nas?.connected ?? false,
    host: nas?.hostname ?? null,
    user: nas?.username ?? null,
    connect: (login: { host: string; user: string; password: string; otp: string }) =>
      ask({ intent: 'connect', ...login }),
    disconnect: () => ask({ intent: 'disconnect' }),
    checkedAt: remote?.at ?? null,
    checking: checks.busy,
    checkRemote
  }
}

export { useNas }
