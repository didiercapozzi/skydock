import { startTransition, useEffect, useRef, useState } from 'react'
import { useFetcher, useNavigation, useSearchParams } from 'react-router'
import type { SubmitTarget } from 'react-router'
import type { z } from 'zod'
import { paramsIn } from './create-safe-routing-engine'
import type {
  AnswerOf,
  PageOf,
  Routes,
  SafeActionArgs,
  SafeHrefArgs
} from './create-safe-routing-engine'

const createSafeRoutingHooks = <const TRoutes extends Routes>({
  href
}: {
  href: <const TPage extends PageOf<TRoutes>>(args: SafeHrefArgs<TRoutes, TPage>) => string
}) => {
  const useSafeFetcher = <const TPage extends PageOf<TRoutes>>(url: TPage) => {
    type Answer = AnswerOf<TRoutes, TPage>
    const { data, load, state, submit } = useFetcher()
    const [answered, setAnswered] = useState<{ tell: (answer: Answer) => void }>()
    const turn = useRef<Promise<unknown>>(Promise.resolve())
    const action = href({ url } as SafeHrefArgs<TRoutes, TPage>)

    useEffect(() => answered?.tell(data), [answered, data])

    const inTurn = (ask: () => Promise<void>) => {
      const answer = turn.current.then(
        () =>
          new Promise<Answer>((tell) => {
            void ask().then(() => startTransition(() => setAnswered({ tell })))
          })
      )
      turn.current = answer
      return answer
    }

    return {
      busy: state !== 'idle',
      load: () => inTurn(() => load(action)),
      submit: (asked: SafeActionArgs<TRoutes, TPage>['actionArgs']) =>
        inTurn(() =>
          submit(asked as SubmitTarget, { method: 'post', encType: 'application/json', action })
        )
    }
  }

  const useSafeSearchParams = <TSchema extends z.ZodObject>(schema: TSchema) => {
    const [current, setCurrent] = useSearchParams()
    const { location } = useNavigation()
    const searchParams = paramsIn(schema, location ? new URLSearchParams(location.search) : current)

    const setSearchParams = (
      values: Partial<z.input<TSchema>>,
      options?: Parameters<typeof setCurrent>[1]
    ) =>
      setCurrent((before) => {
        const next = new URLSearchParams(before)
        const q = JSON.stringify({ ...searchParams, ...values })
        if (q === '{}') next.delete('q')
        else next.set('q', q)
        return next
      }, options)

    return { searchParams, setSearchParams }
  }

  return { useSafeFetcher, useSafeSearchParams }
}

export { createSafeRoutingHooks }
