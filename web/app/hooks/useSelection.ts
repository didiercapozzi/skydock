import { useEffect, useEffectEvent, useRef, useState } from 'react'
import type { Modifiers } from '../components/file-list'
import type { ManifestFile } from '../components/types'
import { typingInField } from '../helpers/keys'
import { idsOf } from '@skydock/scripts/client'

const SECOND_CLICK_MS = 400

type Picks = {
  files: string[]
  anchor: string | null
  jump: string | null
  previewed: string | null
  comparing: [string, string] | null
}

const NOTHING_PICKED: Picks = {
  files: [],
  anchor: null,
  jump: null,
  previewed: null,
  comparing: null
}

const useSelection = ({
  at = '',
  order,
  paused,
  pickable,
  onOpen,
  onDelete
}: {
  at?: string
  order: ManifestFile[]
  pickable: (id: string) => boolean
  paused: boolean
  onOpen: (file: ManifestFile) => void
  onDelete: (ids: string[]) => void
}) => {
  const [held, setHeld] = useState({ at, picks: NOTHING_PICKED })
  if (held.at !== at) setHeld({ at, picks: NOTHING_PICKED })
  const picks = held.at === at ? held.picks : NOTHING_PICKED
  const pickedFiles = picks.files.filter(pickable)
  const lastClick = useRef<{ id: string; at: number } | null>(null)

  const pick = (next: Partial<Picks>) =>
    setHeld((now) => ({ at: now.at, picks: { ...NOTHING_PICKED, ...next } }))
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
    const before = lastClick.current
    const now = Date.now()
    const again = before?.id === id && now - before.at < SECOND_CLICK_MS
    const plain = !e.shiftKey && !e.ctrlKey && !e.metaKey
    lastClick.current = plain && !again ? { id, at: now } : null
    if (e.shiftKey) {
      const range = rangeTo(id, idsOf(lane))
      pickAlso(range ?? [id], range ? picks.anchor : id)
    } else if (!plain) pickFile(file)
    else if (again) onOpen(file)
    else pick({ files: picks.files, previewed: id, anchor: id })
  }

  const selectJump = (groupId: string, e?: Modifiers, open?: string) => {
    const first = picks.jump ?? open
    if ((e?.ctrlKey || e?.metaKey) && first && first !== groupId)
      pick({ ...picks, comparing: [first, groupId] })
    else pick({ jump: picks.jump === groupId ? null : groupId })
  }

  const stopComparing = () => pick({ ...picks, comparing: null })

  const step = (by: number, adding: boolean) => {
    const ids = idsOf(order)
    const from = picks.anchor ? ids.indexOf(picks.anchor) : -1
    const next = ids[Math.max(0, Math.min(ids.length - 1, from + by))]
    if (!next) return
    if (adding) pickAlso([next], next)
    else pick({ ...picks, previewed: next, anchor: next })
    document
      .querySelector(`[data-file="${CSS.escape(next)}"]`)
      ?.scrollIntoView({ block: 'nearest' })
  }

  const onKey = useEffectEvent((e: KeyboardEvent) => {
    if (paused || typingInField(e)) return
    if (e.key === 'Escape') {
      if (picks.comparing) stopComparing()
      else clear()
      return
    }
    if (picks.comparing) return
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
    pickedJump: picks.jump,
    previewed: picks.previewed,
    clickFile,
    pickFile,
    selectJump,
    showJump: (groupId: string) => pick({ jump: groupId }),
    selectFiles: (files: ManifestFile[]) => pickAll(idsOf(files)),
    clear,
    comparing: picks.comparing,
    stopComparing
  }
}

export { useSelection }
