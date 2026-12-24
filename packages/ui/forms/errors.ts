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

export { errorsOf }
