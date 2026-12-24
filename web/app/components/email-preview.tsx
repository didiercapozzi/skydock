import {
  EMAIL_VARIABLES,
  htmlOfText,
  markVariables,
  renderPassengerEmail
} from '@skydock/scripts/client'
import type { EmailLanguage, EmailVariable } from '@skydock/scripts'
import { i18n } from '@lingui/core'
import type { MessageDescriptor } from '@lingui/core'
import { msg, t } from '@lingui/core/macro'
import { useLayoutEffect, useRef, useState } from 'react'
import { cleanEmailHtml } from '../helpers/emailHtml'
import { Mini } from './buttons'
import { Icon } from './icons'
import { INPUT } from './modal'

const PARTS = ['kicker', 'subject', 'body', 'signature'] as const
type Part = (typeof PARTS)[number]
type Words = Record<Part, string>

const STYLES = [
  ['bold', msg`Bold`, 'B', 'font-bold'],
  ['italic', msg`Italic`, 'I', 'font-serif text-title italic'],
  ['insertUnorderedList', msg`List`, null, ''],
  ['removeFormat', msg`Plain text`, 'T̸', '']
] as const

const VARIABLES: Record<EmailVariable, MessageDescriptor> = {
  prénom: msg`their first name`,
  nom: msg`their last name`,
  montage: msg`the montage’s name`,
  date: msg`the day of the jump, in words`,
  contenu: msg`what is ready, “Ta vidéo et tes photos”, as there are`,
  prêt: msg`“est prête” or “sont prêtes”, agreeing with it`,
  vidéos: msg`how many clips, empty with none`,
  photos: msg`how many photos, empty with none`,
  durée: msg`how long the film runs, empty with no film`
}

const TOOL =
  'grid h-7 w-7 place-items-center rounded-corner text-body text-ink-2 hover:bg-well hover:text-ink'

const isOneLine = (part: Part) => part === 'kicker' || part === 'subject'

const oneLine = (text: string) => text.replace(/\s+/g, ' ')

const partAt = (node: Node | null | undefined) => {
  const element = node instanceof Element ? node : node?.parentElement
  const at = element?.closest<HTMLElement>('[data-edit]')
  const part = PARTS.find((one) => one === at?.dataset.edit)
  return at && part ? { at, part } : null
}

const partWritten = () => partAt(window.getSelection()?.anchorNode)

const readAs = (part: Part, at: Element) =>
  isOneLine(part) ? oneLine(at.textContent ?? '') : cleanEmailHtml(at.innerHTML)

const says = (page: Element, words: Words) =>
  PARTS.every((part) => {
    const at = page.querySelector(`[data-edit="${part}"]`)
    const word = isOneLine(part) ? oneLine(words[part]) : cleanEmailHtml(words[part])
    return at !== null && readAs(part, at) === word
  })

const EmailPreview = ({
  words,
  lang,
  shareUrl,
  variables,
  onWrite
}: {
  words: Words
  lang: EmailLanguage
  shareUrl: string
  variables?: Record<EmailVariable, string>
  onWrite: (part: Part, written: string) => void
}) => {
  const page = useRef<HTMLDivElement>(null)
  const caret = useRef<Range | null>(null)
  const [linking, setLinking] = useState<{ range: Range; href: string } | null>(null)
  const { fragment } = renderPassengerEmail({
    ...words,
    body: variables ? markVariables(words.body) : words.body,
    shareUrl,
    lang,
    editable: true
  })
  useLayoutEffect(() => {
    if (page.current && !says(page.current, words)) page.current.innerHTML = fragment
  })

  const keepCaret = () => {
    const selection = window.getSelection()
    if (partWritten() && selection?.rangeCount) caret.current = selection.getRangeAt(0).cloneRange()
  }
  const goBackTo = (range: Range) => {
    const selection = window.getSelection()
    partAt(range.startContainer)?.at.focus()
    selection?.removeAllRanges()
    selection?.addRange(range)
  }
  const putVariable = (name: string) => {
    if (!caret.current) return
    goBackTo(caret.current)
    document.execCommand('insertText', false, `{${name}}`)
  }
  const styleable = () => {
    const written = partWritten()
    return written !== null && !isOneLine(written.part)
  }
  const style = (command: string) => {
    if (!styleable()) return
    document.execCommand(command)
    if (command === 'removeFormat') document.execCommand('unlink')
  }
  const askLink = () => {
    const selection = window.getSelection()
    if (styleable() && selection?.rangeCount)
      setLinking({ range: selection.getRangeAt(0).cloneRange(), href: 'https://' })
  }
  const putLink = () => {
    if (!linking) return
    const { range } = linking
    const href = linking.href.trim()
    setLinking(null)
    if (!/^(https?:\/\/.+|mailto:.+)/.test(href)) return
    goBackTo(range)
    if (range.collapsed)
      document.execCommand('insertHTML', false, cleanEmailHtml(`<a href="${href}">${href}</a>`))
    else document.execCommand('createLink', false, href)
  }
  const paste = (e: React.ClipboardEvent) => {
    const written = partWritten()
    if (!written) return
    e.preventDefault()
    const html = e.clipboardData.getData('text/html')
    const plain = e.clipboardData.getData('text/plain')
    if (isOneLine(written.part)) document.execCommand('insertText', false, oneLine(plain))
    else
      document.execCommand(
        'insertHTML',
        false,
        html ? cleanEmailHtml(html) : htmlOfText(plain.replace(/\n/g, '\n\n'))
      )
  }

  return (
    <div className='flex min-h-75 flex-1 flex-col overflow-hidden rounded-corner border border-line-2'>
      <div className='flex flex-none flex-wrap items-center gap-0.5 border-b border-line-2 bg-well px-2 py-1.5'>
        <span
          role='toolbar'
          aria-label={t`Style`}
          className='flex gap-0.5'>
          {STYLES.map(([command, name, mark, look]) => (
            <button
              key={command}
              type='button'
              aria-label={i18n._(name)}
              title={i18n._(name)}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => style(command)}
              className={`${TOOL} ${look}`}>
              {mark ?? <Icon name='rows' />}
            </button>
          ))}
          <button
            type='button'
            aria-label={t`Link`}
            title={t`Link`}
            onMouseDown={(e) => e.preventDefault()}
            onClick={askLink}
            className={TOOL}>
            <Icon name='link' />
          </button>
        </span>
        {linking && (
          <span className='ml-1.5 flex items-center gap-1'>
            <input
              aria-label={t`Link address`}
              value={linking.href}
              autoFocus
              onChange={(e) => setLinking({ ...linking, href: e.target.value })}
              onKeyDown={(e) => {
                if (e.key === 'Enter') putLink()
                if (e.key !== 'Escape') return
                e.stopPropagation()
                setLinking(null)
              }}
              className={`${INPUT} w-56 py-0.5 text-small`}
            />
            <Mini onClick={putLink}>{t`Add link`}</Mini>
          </span>
        )}
        {variables && (
          <select
            aria-label={t`Put in a variable`}
            value=''
            onChange={(e) => e.target.value && putVariable(e.target.value)}
            className='ml-1.5 h-7 rounded-corner border border-line-strong bg-pane px-1.5 text-small text-ink-2'>
            <option value=''>{t`Put in a variable…`}</option>
            {EMAIL_VARIABLES.map((name) => {
              const here = variables[name]
              return (
                <option
                  key={name}
                  value={name}>
                  {`{${name}} — ${i18n._(VARIABLES[name])}${here ? t` · here “${here}”` : t` · empty here`}`}
                </option>
              )
            })}
          </select>
        )}
        <span className='ml-auto pr-1.5 pl-3 text-micro text-ink-3'>
          {t`Shown as it will arrive — write in it; the signature stays for every email`}
        </span>
      </div>
      <div
        key={`${lang} ${variables ? 'template' : 'email'}`}
        ref={page}
        aria-label={t`Email preview`}
        onInput={(e) => {
          const written = e.target instanceof Node && partAt(e.target)
          if (written) onWrite(written.part, readAs(written.part, written.at))
          keepCaret()
        }}
        onKeyUp={keepCaret}
        onMouseUp={keepCaret}
        onKeyDown={(e) => {
          const written = partWritten()
          if (e.key === 'Enter' && written && isOneLine(written.part)) e.preventDefault()
        }}
        onPaste={paste}
        className='min-h-0 w-full flex-1 overflow-y-auto bg-paper text-stage-ink'
      />
    </div>
  )
}

export { EmailPreview }
export type { Words }
