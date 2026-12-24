import { t } from '@lingui/core/macro'
import { z } from 'zod'
import { storageFolderSchema } from '../../../packages/skydock-scripts/src/storageEntry'
import type { StorageFolder } from '../../../packages/skydock-scripts/src/storageEntry'
import { whyNot } from '../../../packages/ui/forms'
import { routingEngine } from '../helpers/routing'
import { useLoaded } from './useLoaded'

type StorageWhere = { destination?: string; groupId?: string }

const linkedSchema = z.object({ path: z.string(), shareUrl: z.string().nullable() })

const useStorageFolder = (
  where: StorageWhere | null,
  stamp?: unknown,
  onProblem?: (problem: string) => void
) => {
  const { data, problem, again, change } = useLoaded({
    of: where && JSON.stringify(where),
    load: () => routingEngine.loader({ url: '/api/storage-folder', searchParamsArgs: where ?? {} }),
    schema: storageFolderSchema,
    failed: t`The storage could not be reached.`,
    stamp
  })
  const folder: StorageFolder | null = problem === null ? data : { ok: false, reason: problem }
  const link = async (path: string, make: boolean) => {
    const answer = await routingEngine
      .action({
        url: '/api/share-link',
        actionArgs: { intent: make ? 'create' : 'remove', path }
      })
      .catch(() => null)
    const linked = linkedSchema.safeParse(answer).data
    if (linked)
      change((now) =>
        now.ok
          ? {
              ...now,
              files: now.files.map((file) =>
                file.path === linked.path ? { ...file, shareUrl: linked.shareUrl } : file
              )
            }
          : now
      )
    else onProblem?.(whyNot(answer, t`The storage would not do that.`))
  }
  return { folder, again, link }
}

export { useStorageFolder }
export type { StorageWhere }
