import type { z } from 'zod'
import { errorsOf } from './errors'

class Refused extends Error {
  field?: string
}

const refuse: (message: string, field?: string) => never = (message, field) => {
  throw Object.assign(new Refused(message), { field })
}

const refusal = (said: Partial<ReturnType<typeof errorsOf>>) => ({
  success: false as const,
  status: 422 as const,
  ...said
})

const createValidatedFormAction =
  <TActionArgs extends { request: Request }>() =>
  <TSchema extends z.ZodObject, TResult>({
    schema,
    handler
  }: {
    schema: TSchema
    handler: (asked: TActionArgs & { data: z.output<TSchema> }) => TResult | Promise<TResult>
  }) =>
  async (args: TActionArgs) => {
    const parsed = schema.safeParse(await args.request.json())
    if (!parsed.success) return refusal(errorsOf(parsed.error))
    try {
      return await handler({ ...args, data: parsed.data })
    } catch (e) {
      if (!(e instanceof Refused)) console.warn('[Action] not done:', e)
      const message = e instanceof Error ? e.message : String(e)
      return e instanceof Refused && e.field
        ? refusal({ fieldErrors: { [e.field]: message } })
        : refusal({ globalErrors: [message] })
    }
  }

export { createValidatedFormAction, refuse }
