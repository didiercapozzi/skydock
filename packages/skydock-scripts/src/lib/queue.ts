const limited = <T>(atOnce: number) => {
  let running = 0
  const waiting: (() => void)[] = []
  const asked = new Map<string, { answer: Promise<T>; by: (AbortSignal | undefined)[] }>()

  const inTurn = async (by: (AbortSignal | undefined)[], work: () => Promise<T>) => {
    if (running < atOnce) running++
    else await new Promise<void>((go) => waiting.push(go))
    try {
      if (by.every((one) => one?.aborted)) throw new Error('No longer wanted')
      return await work()
    } finally {
      const next = waiting.shift()
      if (next) next()
      else running--
    }
  }

  return (key: string, work: () => Promise<T>, gone?: AbortSignal) => {
    const same = asked.get(key)
    if (same) {
      same.by.push(gone)
      return same.answer
    }
    const by = [gone]
    const answer = inTurn(by, work).finally(() => asked.delete(key))
    asked.set(key, { answer, by })
    return answer
  }
}

export { limited }
