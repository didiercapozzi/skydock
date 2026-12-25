import { useEffect, useEffectEvent, useState } from 'react'
import type { ZodType } from 'zod'

const useLoaded = <T>({
  of = '',
  load,
  schema,
  failed,
  stamp,
  paused = false
}: {
  of?: string | null
  load: (signal: AbortSignal) => Promise<unknown>
  schema: ZodType<T>
  failed: string
  stamp?: unknown
  paused?: boolean
}) => {
  const [read, setRead] = useState<{ of: string; data: T | null; problem: string | null }>()
  const [times, setTimes] = useState(0)
  const ask = useEffectEvent((signal: AbortSignal) => load(signal).catch(() => undefined))
  const hear = useEffectEvent((of: string, answer: unknown) => {
    const parsed = schema.safeParse(answer)
    setRead((last) =>
      parsed.success
        ? { of, data: parsed.data, problem: null }
        : { of, data: last?.of === of ? last.data : null, problem: failed }
    )
  })

  useEffect(() => {
    if (of === null || paused) return
    const asked = new AbortController()
    void ask(asked.signal).then((answer) => {
      if (!asked.signal.aborted) hear(of, answer)
    })
    return () => asked.abort()
  }, [of, stamp, times, paused])

  const now = read?.of === of ? read : undefined
  return {
    data: now?.data ?? null,
    problem: now?.problem ?? null,
    again: () => setTimes((n) => n + 1),
    change: (change: (data: T) => T) =>
      setRead((last) => (last?.data ? { ...last, data: change(last.data), problem: null } : last))
  }
}

export { useLoaded }
