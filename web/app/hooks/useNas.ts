import { t } from '@lingui/core/macro'
import { z } from 'zod'
import { remoteListingSchema } from '@skydock/scripts/client'
import type { StorageLook } from '../../../packages/skydock-scripts/src/storageLook'
import { refusalSchema } from '../../../packages/ui/forms'
import type { Refusal } from '../../../packages/ui/forms'
import { useSafeFetcher } from '../helpers/routing'

const connectionSchema = z.object({
  connected: z.boolean(),
  hostname: z.string().nullable().default(null),
  username: z.string().nullable().default(null)
})

const useNas = (
  { nas, remote }: Partial<StorageLook>,
  hearStorage: (seen: Partial<StorageLook>) => void
) => {
  const connections = useSafeFetcher('/api/nas')
  const checks = useSafeFetcher('/api/remote-files')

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
