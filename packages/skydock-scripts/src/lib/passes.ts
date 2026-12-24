import { inTurns } from './turns'

const oneMorePass = <Args extends unknown[], T>(pass: (...args: Args) => Promise<T>) => {
  const inTurn = inTurns()
  let waiting: Promise<T> | null = null
  return (...args: Args) =>
    (waiting ??= inTurn(() => {
      waiting = null
      return pass(...args)
    }))
}

export { oneMorePass }
