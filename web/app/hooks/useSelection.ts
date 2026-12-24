import { idsOf } from '@skydock/scripts/client'
import { useEffect, useEffectEvent, useState } from 'react'
import type { Modifiers } from '../components/file-list'
import type { ManifestFile } from '../components/types'
import { typingInField } from '../helpers/keys'

type Picks = {
  files: string[]
  anchor: string | null
  previewed: string | null
}

const NOTHING_PICKED: Picks = { files: [], anchor: null, previewed: null }

const useSelection = ({
  cleared = 0,
  order,
  paused,
  pickable,
  onOpen,
  onDelete
}: {
  cleared?: number
  order: ManifestFile[]
  paused: boolean
  pickable: (id: string) => boolean
  onOpen: (file: ManifestFile) => void
  onDelete: (ids: string[]) => void
}) => {
  const [held, setHeld] = useState({ cleared, picks: NOTHING_PICKED })
  const picks = held.cleared === cleared ? held.picks : NOTHING_PICKED
  const pickedFiles = picks.files.filter(pickable)

  const pick = (next: Partial<Picks>) => setHeld({ cleared, picks: { ...NOTHING_PICKED, ...next } })
  const clear = () => pick({})
  const pickAll = (ids: string[]) => {
    const files = ids.filter(pickable)
    pick({ files, anchor: files[0] ?? null })
  }
  const pickAlso = (ids: string[], anchor: string | null) =>
    pick({ files: [...new Set([...pickedFiles, ...ids])].filter(pickable), anchor })

  const pickFile = ({ id }: ManifestFile) => {
    if (pickedFiles.includes(id))
      pick({ files: pickedFiles.filter((other) => other !== id), anchor: id })
    else if (pickable(id)) pickAlso([id], id)
  }

  const rangeTo = (id: string, within: string[]) => {
    const from = picks.anchor ? within.indexOf(picks.anchor) : -1
    const to = within.indexOf(id)
    return from === -1 || to === -1
      ? null
      : within.slice(Math.min(from, to), Math.max(from, to) + 1)
  }

  const clickFile = (file: ManifestFile, lane: ManifestFile[], e: Modifiers) => {
    const { id } = file
    if (e.shiftKey) {
      const range = rangeTo(id, idsOf(lane))
      pickAlso(range ?? [id], range ? picks.anchor : id)
    } else if (e.ctrlKey || e.metaKey) pickFile(file)
    else if (e.detail === 2) onOpen(file)
    else pick({ files: picks.files, previewed: id, anchor: id })
  }

  const step = (by: number, adding: boolean) => {
    const ids = idsOf(order)
    const from = picks.anchor ? ids.indexOf(picks.anchor) : -1
    const next = ids[Math.max(0, Math.min(ids.length - 1, from + by))]
    if (!next) return
    if (adding) pickAlso([next], next)
    else pick({ files: picks.files, previewed: next, anchor: next })
    document
      .querySelector(`[data-file="${CSS.escape(next)}"]`)
      ?.scrollIntoView({ block: 'nearest' })
  }

  const onKey = useEffectEvent((e: KeyboardEvent) => {
    if (paused || typingInField(e)) return
    if (e.key === 'Escape') return clear()
    const targets = pickedFiles.length ? pickedFiles : picks.previewed ? [picks.previewed] : []
    if ((e.key === 'Delete' || e.key === 'Backspace') && targets.length > 0) {
      e.preventDefault()
      onDelete(targets)
    } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'a') {
      e.preventDefault()
      pickAll(idsOf(order))
    } else if (e.key === 'Enter' && targets.length === 1) {
      const file = order.find(({ id }) => id === targets[0])
      if (file) onOpen(file)
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      step(e.key === 'ArrowDown' ? 1 : -1, e.shiftKey)
    }
  })
  useEffect(() => {
    const listen = (e: KeyboardEvent) => onKey(e)
    window.addEventListener('keydown', listen)
    return () => window.removeEventListener('keydown', listen)
  }, [])

  return {
    pickedFiles,
    previewed: picks.previewed,
    clickFile,
    pickFile,
    selectFiles: (files: ManifestFile[]) => pickAll(idsOf(files)),
    clear
  }
}

type Selection = ReturnType<typeof useSelection>

export { useSelection }
export type { Selection }
