import type { FilmEdit } from '@skydock/scripts/client'
import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { fitItemFades } from '../helpers/filmTimeline'

const SAVE_AFTER = 700
const UNDOABLE = 50
const ONE_CHANGE = 400

type Sent = {
  edit: FilmEdit
  said: 'sent' | 'saved' | 'refused'
  why: string | null
  closing: boolean
}

const isSame = (one: FilmEdit, other: FilmEdit) => JSON.stringify(one) === JSON.stringify(other)

const useFilmEdit = ({
  laid,
  send
}: {
  laid: FilmEdit
  send: (edit: FilmEdit) => Promise<string | null>
}) => {
  const [versions, setVersions] = useState<FilmEdit[]>([])
  const [last, setLast] = useState<Sent | null>(null)
  const series = useRef<{ base: FilmEdit | null; held: boolean; at: number }>({
    base: null,
    held: false,
    at: 0
  })
  const queue = useRef<Promise<unknown>>(Promise.resolve())

  const edit = (last !== null || versions.length > 1 ? versions.at(-1) : null) ?? laid
  const sent = last?.edit === edit ? last : null
  const unsaved = sent ? sent.said !== 'saved' : last !== null || edit !== laid
  const waiting = unsaved && sent === null

  const save = async (closing = false) => {
    setLast({ edit, said: 'sent', why: null, closing })
    const answer = queue.current.then(() => send(edit))
    queue.current = answer
    const why = await answer
    setLast((now) =>
      now?.edit === edit ? { edit, said: why === null ? 'saved' : 'refused', why, closing } : now
    )
    return why === null
  }

  const saveByItself = useEffectEvent(() => {
    if (unsaved && sent?.said !== 'sent') void save()
  })
  useEffect(() => {
    if (!waiting) return
    const timer = setTimeout(() => saveByItself(), SAVE_AFTER)
    return () => clearTimeout(timer)
  }, [edit, waiting])
  useEffect(() => () => saveByItself(), [])

  const put = (wanted: FilmEdit, base: FilmEdit) => {
    const next = fitItemFades(wanted)
    setVersions((was) => {
      const all = was.length > 1 || last !== null ? was : [base]
      const before = all.slice(0, all.lastIndexOf(base) + 1)
      return isSame(next, base) ? before : [...before, next].slice(-UNDOABLE - 1)
    })
  }

  const change = (next: FilmEdit) => {
    const now = performance.now()
    const { base, held, at } = series.current
    const from = base !== null && (held || now - at <= ONE_CHANGE) ? base : edit
    series.current = { base: from, held, at: now }
    put(next, from)
  }

  const act = (next: FilmEdit) => {
    series.current.base = null
    put(next, edit)
  }

  const undo = () => {
    series.current.base = null
    setVersions((was) => (was.length > 1 ? was.slice(0, -1) : was))
  }

  const close = async () => {
    if (!unsaved || (sent?.closing && sent.said === 'refused')) return true
    return sent?.closing ? false : save(true)
  }

  return {
    edit,
    change,
    act,
    undo,
    undoable: versions.length > 1,
    unsaved,
    refused: sent?.said === 'refused',
    why: sent?.why ?? null,
    forgetWhy: () => setLast((now) => now && { ...now, why: null }),
    save,
    close,
    press: {
      onPointerDownCapture: () => {
        series.current = { ...series.current, base: null, held: true }
      },
      onPointerUp: () => {
        series.current.held = false
      },
      onPointerCancel: () => {
        series.current.held = false
      }
    }
  }
}

export { useFilmEdit }
