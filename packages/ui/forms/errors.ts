import { z } from 'zod'

const errorsOf = (error: z.ZodError) => {
  const { formErrors, fieldErrors } = z.flattenError(error)
  return {
    globalErrors: formErrors,
    fieldErrors: Object.fromEntries(
      Object.entries<string[] | undefined>(fieldErrors).map(([field, said]) => [field, said?.[0]])
    )
  }
}

const refusalSchema = z.object({
  success: z.literal(false),
  globalErrors: z.array(z.string()).optional(),
  fieldErrors: z.record(z.string(), z.string().optional()).optional()
})

type Refusal = z.infer<typeof refusalSchema>

const refusalOf = (answer: unknown, otherwise: string) => {
  if (answer === null) return otherwise
  const refused = refusalSchema.safeParse(answer).data
  return refused ? (refused.globalErrors?.[0] ?? otherwise) : null
}

export { errorsOf, refusalOf, refusalSchema }
export type { Refusal }
