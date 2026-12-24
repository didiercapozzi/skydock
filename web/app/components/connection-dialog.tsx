import { i18n } from '@lingui/core'
import type { MessageDescriptor } from '@lingui/core'
import { msg, t } from '@lingui/core/macro'
import { z } from 'zod'
import { Form, FormField, GlobalErrors, useForm } from '../../../packages/ui/forms'
import { Go, Mini } from './buttons'
import { INPUT, Modal, Spacer } from './modal'

const saying = (message: MessageDescriptor) => ({ error: () => i18n._(message) })

const connectionSchema = z.object({
  host: z
    .string()
    .min(1, saying(msg`Hostname is required`))
    .url(saying(msg`Must be a valid URL (e.g. https://nas.local:5001)`)),
  user: z
    .string()
    .min(1, saying(msg`Username is required`))
    .min(2, saying(msg`Username must be at least 2 characters`)),
  password: z
    .string()
    .min(1, saying(msg`Password is required`))
    .min(3, saying(msg`Password must be at least 3 characters`)),
  otp: z.union([z.literal(''), z.string().regex(/^\d{6}$/, saying(msg`The code is 6 digits`))])
})

const FORM_ID = 'nas-connect'

type ConnectionDialogProps = {
  onConnect: (login: z.infer<typeof connectionSchema>) => Promise<void>
  onCancel: () => void
  error?: string
  codeAsked?: string
}

const ConnectionDialog = ({ onConnect, onCancel, error, codeAsked }: ConnectionDialogProps) => {
  const form = useForm({
    schema: connectionSchema,
    defaultValues: { host: '', user: '', password: '', otp: '' },
    onSubmit: onConnect
  })

  return (
    <Modal
      data-connection-dialog='true'
      label={t`Connect to the storage`}
      title={t`Connect to the storage`}
      onClose={form.submitting ? undefined : onCancel}
      footer={
        <>
          <Spacer />
          <Mini
            disabled={form.submitting}
            onClick={onCancel}>
            {t`Cancel`}
          </Mini>
          <Go
            type='submit'
            form={FORM_ID}
            disabled={form.submitting}>
            {form.submitting ? t`Connecting…` : t`Connect`}
          </Go>
        </>
      }>
      <GlobalErrors errors={error ? [error] : []} />
      <Form
        id={FORM_ID}
        onSubmit={form.submit}
        className='flex flex-col gap-2.5'>
        <FormField
          {...form.field('host')}
          label={t`Storage address`}>
          {(control) => (
            <input
              {...control}
              type='text'
              placeholder='https://nas.local:5001'
              className={`w-full ${INPUT}`}
            />
          )}
        </FormField>
        <FormField
          {...form.field('user')}
          label={t`Username`}>
          {(control) => (
            <input
              {...control}
              type='text'
              placeholder='admin'
              className={`w-full ${INPUT}`}
            />
          )}
        </FormField>
        <FormField
          {...form.field('password')}
          label={t`Password`}>
          {(control) => (
            <input
              {...control}
              type='password'
              placeholder='••••••••'
              className={`w-full ${INPUT}`}
            />
          )}
        </FormField>
        {codeAsked && (
          <FormField
            {...form.field('otp')}
            label={t`2-step verification code`}>
            {(control) => (
              <>
                <input
                  {...control}
                  type='text'
                  inputMode='numeric'
                  autoComplete='one-time-code'
                  maxLength={6}
                  placeholder='123456'
                  autoFocus
                  className={`w-full font-mono tracking-spaced ${INPUT}`}
                />
                <span
                  role='status'
                  className='mt-1 block text-small text-ink-2'>
                  {codeAsked}
                </span>
              </>
            )}
          </FormField>
        )}
      </Form>
    </Modal>
  )
}

export { ConnectionDialog }
