import {
  asEmailHtml,
  DEFAULT_TEMPLATES,
  fillEmailTemplate,
  gmailComposeUrl,
  kickerOf,
  mailtoUrl,
  renderPassengerEmail,
  variablesOf
} from '@skydock/scripts/client'
import type { EmailFacts, EmailLanguage } from '@skydock/scripts'
import { plural, t } from '@lingui/core/macro'
import { useState } from 'react'
import { copyLaidOut, copyText } from '../helpers/clipboard'
import { cleanEmailHtml } from '../helpers/emailHtml'
import { useCopied } from '../hooks/useCopied'
import { setEmailTemplate, useEmailTemplate } from '../hooks/useEmailTemplate'
import { setMailApp, useMailApp } from '../hooks/useMailApp'
import type { MailApp } from '../hooks/useMailApp'
import { setSignature, useSignature } from '../hooks/useSignature'
import { Go, Mini, Seg } from './buttons'
import { EmailPreview } from './email-preview'
import type { Words } from './email-preview'
import { Icon } from './icons'
import { Modal, Spacer } from './modal'
import { ShareQr } from './share-qr'
import { localeDate } from './utils'

type Emailed = { at: number; to?: string }

const EYEBROW = 'text-micro font-bold text-ink-3'
const FIELD =
  'h-9.5 min-w-0 flex-1 rounded-corner border-0 bg-well px-3 text-body text-ink placeholder:font-normal placeholder:text-ink-3'
const QUIET =
  'inline-flex h-7 items-center rounded-corner px-2.25 text-body font-medium text-ink-2 hover:bg-well hover:text-ink'

const readable = (written: string) => cleanEmailHtml(asEmailHtml(written))

const TakenNow = ({ url, firstname }: { url: string; firstname: string | null }) => {
  const [shown, setShown] = useState(false)
  return (
    <>
      <span className={EYEBROW}>{t`At the counter`}</span>
      <span className='text-title leading-title font-semibold tracking-title'>
        {firstname === null
          ? t`The link can be taken with a phone, before the email has even gone.`
          : t`${firstname} can take the link with a phone, before the email has even gone.`}
      </span>
      {shown ? (
        <span className='self-start rounded-corner border border-line-2 bg-white p-1.5'>
          <ShareQr
            url={url}
            size={196}
          />
        </span>
      ) : (
        <span className='grid h-52.5 w-52.5 place-items-center rounded-corner border border-dashed border-line-strong'>
          <Mini
            pressed={false}
            title={t`The link as a QR code, for a phone to take it now`}
            onClick={() => setShown(true)}>
            {t`QR code`}
          </Mini>
        </span>
      )}
      <span className='flex items-center gap-2'>
        <span className='min-w-0 font-mono text-micro break-all text-ink-3'>
          {url.replace(/^https?:\/\//, '')}
        </span>
        {shown && (
          <>
            <Spacer />
            <Mini
              pressed
              title={t`Scan it with a phone’s camera to open the link`}
              onClick={() => setShown(false)}>
              {t`QR code`}
            </Mini>
          </>
        )}
      </span>
    </>
  )
}

const SentIt = ({
  emailed,
  opened,
  onSay
}: {
  emailed?: Emailed | null
  opened?: MailApp
  onSay: (sent: boolean) => void
}) => {
  const box = 'mt-auto flex flex-col gap-2 rounded-corner border border-line-2 bg-pane p-4'
  const heading = 'text-title leading-none font-semibold tracking-title'
  if (emailed) {
    const { to } = emailed
    const on = localeDate(emailed.at)
    return (
      <div className={box}>
        <span className={`${heading} text-up`}>
          ✓ {to ? t`Sent ${on} to ${to}` : t`Sent ${on}`}
        </span>
        <span className='flex'>
          <Mini
            title={t`It was not sent after all`}
            onClick={() => onSay(false)}>
            {t`Undo`}
          </Mini>
        </span>
      </div>
    )
  }
  const Say = opened ? Go : Mini
  return (
    <div
      role={opened && 'status'}
      className={box}>
      <span className={heading}>{t`Sent it?`}</span>
      <span className='text-micro leading-normal text-ink-3'>
        {opened === 'gmail'
          ? t`The mail was opened in Gmail from here. Say so once it went, and the storage’s list records it.`
          : opened
            ? t`The mail was opened in the mail program from here. Say so once it went, and the storage’s list records it.`
            : t`Say so once the email went, and the storage’s list records it.`}
      </span>
      <span className='mt-1 flex'>
        <Say
          title={t`Say on the storage’s list that they have their link`}
          onClick={() => onSay(true)}>
          {opened ? t`Yes — mark as sent` : t`Mark as sent`}
        </Say>
      </span>
    </div>
  )
}

const WasItSent = ({ who, onAnswer }: { who: string; onAnswer: (sent: boolean) => void }) => (
  <Modal
    label={t`Was the email sent?`}
    title={t`Was the email sent?`}
    sub={who}
    footer={
      <>
        <Spacer />
        <Mini
          title={t`Not sent: it stays to email`}
          onClick={() => onAnswer(false)}>
          {t`Not sent`}
        </Mini>
        <Go
          title={t`Say on the storage’s list that they have their link`}
          onClick={() => onAnswer(true)}>
          {t`Yes — it was sent`}
        </Go>
      </>
    }>
    <p className='m-0 text-body text-ink-2'>
      {t`The mail was opened from here. Say whether it went: the storage’s list records it, and the montage stays to email until it does.`}
    </p>
  </Modal>
)

const EmailDialog = ({
  about,
  emailed,
  canRecord,
  onRecord,
  onClose
}: {
  about: EmailFacts & { shareUrl: string }
  emailed?: Emailed | null
  canRecord: boolean
  onRecord: (sent: boolean, to: string) => void
  onClose: () => void
}) => {
  const { firstname, shareUrl } = about
  const who = `${firstname} ${about.lastname}`.trim()
  const [lang, setLang] = useState<EmailLanguage>('fr')
  const [greets, setGreets] = useState(true)
  const [to, setTo] = useState(emailed?.to ?? '')
  const [typed, setTyped] = useState<Partial<Words>>({})
  const [writingTemplate, setWritingTemplate] = useState(false)
  const [opened, setOpened] = useState<{ app: MailApp; asking: boolean } | null>(null)
  const { copied, copy } = useCopied()
  const mailApp = useMailApp()
  const signature = readable(useSignature())
  const stored = useEmailTemplate(lang)
  const template = {
    kicker: kickerOf(stored, lang),
    subject: stored.subject,
    body: readable(stored.body)
  }
  const facts = { ...about, greets }
  const email = { ...fillEmailTemplate(template, facts, lang), ...typed, signature }
  const words = writingTemplate ? { ...template, signature } : email

  const write = (part: keyof Words, written: string) => {
    if (part === 'signature') setSignature(written)
    else if (writingTemplate) setEmailTemplate(lang, { ...template, [part]: written })
    else setTyped({ ...typed, [part]: written })
  }
  const speak = (next: EmailLanguage) => {
    setLang(next)
    setTyped({})
  }
  const greet = (next: boolean) => {
    setGreets(next)
    setTyped({})
  }
  const closeTemplate = () => {
    setWritingTemplate(false)
    setTyped({})
  }

  const { fragment, text } = renderPassengerEmail({ ...email, shareUrl, lang })
  const openMail = async () => {
    const { subject } = email
    setOpened({ app: mailApp, asking: canRecord && !emailed })
    await copy(mailApp, copyLaidOut(fragment, text))
    if (mailApp === 'gmail') window.open(gmailComposeUrl({ to, subject }), '_blank', 'noopener')
    else window.location.assign(mailtoUrl({ to, subject }))
  }
  const pasteIt = copied === mailApp && t`✓ Copied — paste it into the message`
  const holds = [
    about.videos ? t`film` : '',
    about.photos ? plural(about.photos, { one: '# photo', other: '# photos' }) : ''
  ]
    .filter(Boolean)
    .join(t` and `)

  return (
    <>
      <Modal
        label={t`Email the link`}
        title={t`Email the link`}
        sub={[who, about.day, holds].filter(Boolean).join(' · ')}
        aside={
          <Seg
            label={t`Language of the email`}
            value={lang}
            options={[
              ['fr', 'Français', 'FR'],
              ['en', 'English', 'EN'],
              ['de', 'Deutsch', 'DE']
            ]}
            onPick={speak}
          />
        }
        full
        onClose={onClose}
        footer={
          writingTemplate ? (
            <>
              <span className='text-micro text-ink-3'>{t`Kept as it is written, for every email.`}</span>
              <Spacer />
              <Go onClick={closeTemplate}>{t`Done — back to this email`}</Go>
            </>
          ) : (
            <>
              <span className='min-w-0 text-micro leading-normal text-ink-3'>
                {t`SkyDock sends nothing: it copies the email and opens a new message with the address and subject filled in. Click into it, paste (Ctrl+V, or ⌘V on a Mac) and press Send.`}
              </span>
              <Spacer />
              <Mini onClick={onClose}>{t`Close`}</Mini>
              <Seg
                label={t`Open the message in`}
                value={mailApp}
                options={[
                  ['gmail', 'Gmail'],
                  ['mailto', t`Mail program`]
                ]}
                onPick={setMailApp}
              />
              <Go
                title={t`Copies the email and opens a new message, addressed and titled — paste it in, then press Send`}
                onClick={() => void openMail()}>
                <Icon name='mail' />
                <span aria-hidden='true'>{pasteIt || t`Copy & open`}</span>
                <span className='sr-only'>
                  {pasteIt ||
                    (mailApp === 'gmail' ? t`Copy & open Gmail` : t`Copy & open my mail app`)}
                </span>
              </Go>
            </>
          )
        }>
        <div className='grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_340px]'>
          <div className='flex min-h-0 flex-col gap-3 overflow-y-auto border-r border-line-2 px-6 py-4.5'>
            <label className='flex items-center gap-3.5'>
              <span className={`${EYEBROW} w-11 flex-none`}>{t`To`}</span>
              <input
                type='email'
                value={to}
                autoFocus
                placeholder={t`name@example.com — or type it in Gmail`}
                onChange={(e) => setTo(e.target.value)}
                className={`${FIELD} font-medium`}
              />
            </label>
            {writingTemplate && (
              <p className='m-0 rounded-r-corner border-l-3 border-pick bg-pick-soft px-3 py-2.25 text-small text-ink-2'>
                <b className='text-ink'>{t`The template for every email.`}</b>{' '}
                {t`What is written here is kept on this machine and drafts every email; each`}{' '}
                {'{variable}'}{' '}
                {t`is filled from their montage. A line whose variables are all empty for a montage — no film, no photos — is left out of their email.`}
              </p>
            )}
            <label className='flex items-center gap-3.5'>
              <span className={`${EYEBROW} max-w-24 min-w-11 flex-none`}>
                {writingTemplate ? t`Subject — for every email` : t`Subject`}
              </span>
              <input
                type='text'
                value={words.subject}
                onChange={(e) => write('subject', e.target.value)}
                className={`${FIELD} font-semibold`}
              />
            </label>
            <EmailPreview
              words={words}
              lang={lang}
              shareUrl={shareUrl}
              variables={writingTemplate ? variablesOf(facts, lang) : undefined}
              onWrite={write}
            />
            <div className='flex flex-none flex-wrap items-center gap-2'>
              <Mini
                title={t`Laid out as shown, to paste into any mail`}
                onClick={() => void copy('email', copyLaidOut(fragment, text))}>
                {copied === 'email' ? t`✓ copied — paste it` : t`Copy email`}
              </Mini>
              <Mini onClick={() => void copy('subject', copyText(email.subject))}>
                {copied === 'subject' ? t`✓ copied` : t`Copy subject`}
              </Mini>
              <Mini
                title={shareUrl}
                onClick={() => void copy('link', copyText(shareUrl))}>
                {copied === 'link' ? t`✓ copied` : t`Copy link`}
              </Mini>
              <label className={`${QUIET} gap-1.5`}>
                <input
                  type='checkbox'
                  checked={greets}
                  onChange={(e) => greet(e.target.checked)}
                />
                {t`Greet by first name`}
              </label>
              <Spacer />
              {writingTemplate ? (
                <button
                  type='button'
                  title={t`Put the template back as SkyDock first wrote it`}
                  onClick={() => setEmailTemplate(lang, DEFAULT_TEMPLATES[lang])}
                  className={QUIET}>
                  {t`Back to the first template`}
                </button>
              ) : (
                <button
                  type='button'
                  title={t`Change the email every montage sends, with the words that change as variables`}
                  onClick={() => setWritingTemplate(true)}
                  className={QUIET}>
                  {t`Edit the template…`}
                </button>
              )}
            </div>
          </div>
          <div className='flex min-h-0 flex-col gap-3.5 overflow-y-auto bg-well px-5.5 py-5'>
            <TakenNow
              url={shareUrl}
              firstname={greets ? firstname : null}
            />
            {canRecord && (
              <SentIt
                emailed={emailed}
                opened={opened?.app}
                onSay={(sent) => onRecord(sent, to)}
              />
            )}
          </div>
        </div>
      </Modal>
      {opened?.asking && (
        <WasItSent
          who={who}
          onAnswer={(sent) => {
            setOpened({ ...opened, asking: false })
            if (sent) onRecord(true, to)
          }}
        />
      )}
    </>
  )
}

export { EmailDialog }
