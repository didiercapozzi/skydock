import { useState } from 'react'
import type { Destination, ManifestFile, ManifestGroup } from '../components/types'
import { useSafeFetcher } from '../helpers/routing'

const useGroups = (initialGroups: ManifestGroup[]) => {
  const [groups, setGroups] = useState<ManifestGroup[]>(initialGroups)
  const { submit, state, data } = useSafeFetcher()
  const [edits, setEdits] = useState(0)

  const updateGroups = (
    next: ManifestGroup[],
    fileUpdates?: ManifestFile[],
    destinations?: Destination[]
  ) => {
    setEdits((n) => n + 1)
    setGroups(next)
    submit({
      url: '/api/manifest',
      actionArgs: {
        intent: 'save-groups',
        groups: next,
        ...(fileUpdates ? { fileUpdates } : {}),
        ...(destinations ? { destinations } : {})
      }
    })
  }

  return { groups, setGroups, updateGroups, edits, saving: state !== 'idle', answered: data }
}

export { useGroups }
