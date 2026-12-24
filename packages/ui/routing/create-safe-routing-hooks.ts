import { useFetcher, useNavigation, useSearchParams } from 'react-router'
import type { SubmitTarget } from 'react-router'
import type { z } from 'zod'
import { paramsIn } from './create-safe-routing-engine'
import type { PageOf, Routes, SafeActionArgs, SafeHrefArgs } from './create-safe-routing-engine'

const createSafeRoutingHooks = <const TRoutes extends Routes>({
  href
}: {
  href: <const TPage extends PageOf<TRoutes>>(args: SafeHrefArgs<TRoutes, TPage>) => string
}) => {
  const useSafeFetcher = () => {
    const fetcher = useFetcher()

    const submit = <const TPage extends PageOf<TRoutes>>(args: SafeActionArgs<TRoutes, TPage>) =>
      fetcher.submit(args.actionArgs as SubmitTarget, {
        method: 'post',
        encType: 'application/json',
        action: href(args)
      })

    const load = <const TPage extends PageOf<TRoutes>>(args: SafeHrefArgs<TRoutes, TPage>) =>
      fetcher.load(href(args))

    return { ...fetcher, load, submit }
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
