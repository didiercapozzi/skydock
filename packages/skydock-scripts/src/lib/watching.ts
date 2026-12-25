import { singleFlight } from './singleFlight'

const every = (ms: number, look: () => Promise<unknown>) => {
  const turn = singleFlight(look)
  const again = () => void turn().catch(() => undefined)
  again()
  const timer = setInterval(again, ms)
  return () => clearInterval(timer)
}

const whileWatched = (
  ms: number,
  look: (outputDir: string) => Promise<unknown>,
  forget?: () => void
) => {
  let watching = 0
  let stop = () => {}
  return (outputDir: string) => {
    if (watching === 0) stop = every(ms, () => look(outputDir))
    watching++
    return () => {
      watching--
      if (watching > 0) return
      stop()
      forget?.()
    }
  }
}

export { every, whileWatched }
