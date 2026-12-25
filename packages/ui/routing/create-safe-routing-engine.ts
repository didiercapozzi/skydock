import { href as hrefOf } from 'react-router'
import type { z } from 'zod'

type Routes = { pages: object; routeFiles: object; routeModules: object }

type PageOf<TRoutes extends Routes> = Extract<keyof TRoutes['pages'], string>

type RouteIdOf<TRoutes extends Routes, TPage extends PageOf<TRoutes>> = {
  [TFile in keyof TRoutes['routeFiles']]: TRoutes['routeFiles'][TFile] extends {
    id: infer TId
    page: infer TOf
  }
    ? TPage extends TOf
      ? Extract<TId, keyof TRoutes['routeModules']>
      : never
    : never
}[keyof TRoutes['routeFiles']]

type ModuleOf<
  TRoutes extends Routes,
  TPage extends PageOf<TRoutes>
> = TRoutes['routeModules'][RouteIdOf<TRoutes, TPage>]

type InputOf<TModule, TKey extends PropertyKey> =
  TModule extends Record<TKey, infer TSchema>
    ? TSchema extends z.ZodType
      ? z.input<TSchema>
      : never
    : never

type ResultOf<TModule, TKey extends PropertyKey> =
  TModule extends Record<TKey, (...args: never[]) => infer TResult> ? Awaited<TResult> : never

type AnswerOf<TRoutes extends Routes, TPage extends PageOf<TRoutes>> =
  | ResultOf<ModuleOf<TRoutes, TPage>, 'action'>
  | ResultOf<ModuleOf<TRoutes, TPage>, 'loader'>

type ParamsPart<
  TRoutes extends Routes,
  TPage extends PageOf<TRoutes>
> = TRoutes['pages'][TPage] extends {
  params: infer TParams
}
  ? keyof TParams extends never
    ? { params?: never }
    : { params: TParams }
  : never

type SearchPart<TArgs> = [TArgs] extends [never]
  ? { searchParamsArgs?: never }
  : {} extends TArgs
    ? { searchParamsArgs?: TArgs }
    : { searchParamsArgs: TArgs }

type SafeHrefArgs<TRoutes extends Routes, TPage extends PageOf<TRoutes>> = {
  url: TPage
} & ParamsPart<TRoutes, TPage> &
  SearchPart<InputOf<ModuleOf<TRoutes, TPage>, 'searchParamsArgs'>>

type SafeActionArgs<TRoutes extends Routes, TPage extends PageOf<TRoutes>> = SafeHrefArgs<
  TRoutes,
  TPage
> & { actionArgs: InputOf<ModuleOf<TRoutes, TPage>, 'actionArgs'> }

const untypedHref = hrefOf as unknown as (
  path: string,
  params?: Record<string, string | undefined>
) => string

const paramsIn = <TSchema extends z.ZodObject>(schema: TSchema, params: URLSearchParams) => {
  try {
    return schema.parse(JSON.parse(params.get('q') ?? '{}'))
  } catch {
    return schema.parse({})
  }
}

const createSafeRoutingEngine = <const TRoutes extends Routes>() => {
  const href = <const TPage extends PageOf<TRoutes>>({
    url,
    params,
    searchParamsArgs
  }: SafeHrefArgs<TRoutes, TPage>) => {
    const pathname = untypedHref(url, params)
    return searchParamsArgs === undefined
      ? pathname
      : `${pathname}?${new URLSearchParams({ q: JSON.stringify(searchParamsArgs) })}`
  }

  const ask = async <TResult>(where: string, init?: RequestInit) => {
    const response = await fetch(where, init)
    const said = await response.text()
    try {
      return JSON.parse(said) as TResult
    } catch {
      throw new Error(said || response.statusText)
    }
  }

  const loader = <const TPage extends PageOf<TRoutes>>(args: SafeHrefArgs<TRoutes, TPage>) =>
    ask<ResultOf<ModuleOf<TRoutes, TPage>, 'loader'>>(href(args))

  const action = <const TPage extends PageOf<TRoutes>>(args: SafeActionArgs<TRoutes, TPage>) =>
    ask<ResultOf<ModuleOf<TRoutes, TPage>, 'action'>>(href(args), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(args.actionArgs)
    })

  const upload = <const TPage extends PageOf<TRoutes>>({
    body,
    ...args
  }: SafeHrefArgs<TRoutes, TPage> & { body: FormData }) =>
    ask<ResultOf<ModuleOf<TRoutes, TPage>, 'action'>>(href(args as never), {
      method: 'POST',
      body
    })

  const parseSearchParams = <TSchema extends z.ZodObject>(
    schema: TSchema,
    { request }: { request: Request }
  ) => paramsIn(schema, new URL(request.url).searchParams)

  return { action, href, loader, parseSearchParams, upload }
}

export { createSafeRoutingEngine, paramsIn }
export type { AnswerOf, PageOf, Routes, SafeActionArgs, SafeHrefArgs }
