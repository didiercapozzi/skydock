import type { ChangeEvent, ComponentProps, FormEvent, ReactNode } from 'react'
import { useId, useState } from 'react'
import type { z } from 'zod'
import { errorsOf } from './errors'

const useForm = <TSchema extends z.ZodObject, TName extends keyof z.input<TSchema> & string>({
  schema,
  defaultValues,
  onSubmit
}: {
  schema: TSchema
  defaultValues: Record<TName, string>
  onSubmit: (values: z.output<TSchema>) => void | Promise<void>
}) => {
  const [values, setValues] = useState(defaultValues)
  const [refused, setRefused] = useState<Record<TName, string> | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const wrong = refused && schema.safeParse(refused).error
  const errors = wrong ? errorsOf(wrong).fieldErrors : {}

  const field = (name: TName) => ({
    name,
    value: values[name],
    error: refused?.[name] === values[name] ? errors[name] : undefined,
    onChange: ({ target }: ChangeEvent<HTMLInputElement>) =>
      setValues((now) => ({ ...now, [name]: target.value }))
  })

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    const parsed = schema.safeParse(values)
    setRefused(parsed.success ? null : values)
    if (!parsed.success) return
    setSubmitting(true)
    const sending = async () => onSubmit(parsed.data)
    await sending().finally(() => setSubmitting(false))
  }

  return { values, field, submit, submitting }
}

const Form = (props: ComponentProps<'form'>) => (
  <form
    noValidate
    {...props}
  />
)

const FormField = ({
  label,
  description,
  className = '',
  error,
  children,
  ...bound
}: Omit<ReturnType<ReturnType<typeof useForm>['field']>, 'error'> & {
  error?: string
  label: string
  description?: string
  className?: string
  children: (
    control: typeof bound & { id: string; 'aria-invalid': boolean; 'aria-describedby'?: string }
  ) => ReactNode
}) => {
  const id = useId()
  const said = error ?? description
  return (
    <div className={`flex flex-col gap-1 ${className}`}>
      <label
        htmlFor={id}
        className='text-small text-muted-foreground'>
        {label}
      </label>
      {children({
        ...bound,
        id,
        'aria-invalid': error !== undefined,
        'aria-describedby': said && `${id}-said`
      })}
      {said && (
        <span
          id={`${id}-said`}
          role={error && 'alert'}
          className={
            error ? 'text-micro font-medium text-destructive' : 'text-micro text-muted-foreground'
          }>
          {said}
        </span>
      )}
    </div>
  )
}

const GlobalErrors = ({ errors }: { errors: string[] }) =>
  errors.length > 0 && (
    <div
      role='alert'
      aria-live='assertive'
      className='rounded-corner bg-destructive/10 px-2.5 py-2 text-small text-destructive'>
      {errors.map((error) => (
        <p key={error}>{error}</p>
      ))}
    </div>
  )

export { Form, FormField, GlobalErrors, useForm }
