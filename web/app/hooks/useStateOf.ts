import { useState } from 'react'

const useStateOf = <T>(of: unknown, first: T) => {
  const [held, setHeld] = useState({ of, value: first })
  const valueIn = (now: typeof held) => (now.of === of ? now.value : first)
  const set = (next: T | ((now: T) => T)) =>
    setHeld((now) => ({ of, value: next instanceof Function ? next(valueIn(now)) : next }))
  return [valueIn(held), set] as const
}

export { useStateOf }
