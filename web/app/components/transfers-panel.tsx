import { plural, t } from '@lingui/core/macro'
import type { Transfer } from '@skydock/scripts'
import { transfersFileSchema } from '@skydock/scripts/client'
import { useState } from 'react'
import { whyNot } from '../../../packages/ui/forms'
import { dsmFolderUrl } from '../helpers/dsm'
import { routingEngine } from '../helpers/routing'
import { useLoaded } from '../hooks/useLoaded'
import { Problem } from './blurbs'
import { Mini } from './buttons'
import { Icon } from './icons'
import type { IconName } from './icons'
import { RunningNow } from './running-now'
import { ProgressRows } from './progress-panel'
import type { ProgressRow } from './progress-panel'
import { dateLabel, hhmm } from './utils'

const ICON: Record<Transfer['kind'], IconName> = {
  upload: 'upload',
  import: 'copying',
  camera: 'camera',
  bring: 'back',
  delete: 'camera'
}

const rowsOf = (transfer: Transfer, dsmHost?: string | null): ProgressRow[] =>
  transfer.items.map((item, at) => ({
    key: `${item.to ?? ''}/${item.name}:${at}`,
    name: item.name,
    size: item.size,
    at:
      item.result === 'done'
        ? 'done'
        : item.result === 'skipped'
          ? 'skipped'
          : item.result === 'failed'
            ? 'failed'
            : 'later',
    ...(item.to || item.note ? { title: item.to ? `${item.to}/${item.name}` : item.note } : {}),
    ...(item.result === 'left' ? { note: t`not reached` } : {}),
    ...(transfer.kind === 'upload' && dsmHost && item.to
      ? { href: dsmFolderUrl(dsmHost, `${item.to}/${item.name}`) ?? undefined }
      : {}),
    ...(item.note === 'taken' ? { note: t`already on the storage` } : {}),
    ...(item.result === 'skipped' && transfer.kind === 'upload'
      ? { note: t`already uploaded — not sent again` }
      : {})
  }))

const tally = (transfer: Transfer) => {
  const done = transfer.items.filter((item) => item.result === 'done').length
  const there =
    transfer.items.filter((item) => item.result === 'skipped').length + (transfer.passedOver ?? 0)
  const wrong = transfer.items.filter(
    (item) => item.result === 'failed' || item.result === 'left'
  ).length
  return [
    done > 0 ? t`${done} done` : null,
    there > 0 ? t`${there} already there` : null,
    wrong > 0 ? t`${wrong} not done` : null
  ]
    .filter(Boolean)
    .join(' · ')
}

const outcomeOf = (transfer: Transfer) =>
  transfer.state === 'done'
    ? { word: t`done`, tone: 'text-up' }
    : transfer.state === 'cancelled'
      ? { word: t`cancelled`, tone: 'text-ink-3' }
      : { word: t`failed`, tone: 'text-bin' }

const kindOf = (transfer: Transfer) =>
  transfer.kind === 'upload'
    ? t`Uploaded`
    : transfer.kind === 'import'
      ? t`Copied in`
      : transfer.kind === 'bring'
        ? t`Brought back`
        : transfer.kind === 'delete'
          ? t`Deleted from the camera`
          : t`Copied off`

const Entry = ({
  transfer,
  dsmHost,
  open,
  onToggle,
  onForget
}: {
  transfer: Transfer
  dsmHost?: string | null
  open: boolean
  onToggle: () => void
  onForget: () => void
}) => {
  const { word, tone } = outcomeOf(transfer)
  const what = kindOf(transfer)
  const label = transfer.label
  const when = `${dateLabel(transfer.at)} ${hhmm(transfer.at)}`
  const counts = tally(transfer)
  const reason = transfer.reason ?? ''
  const more = transfer.more ?? 0
  return (
    <li className='rounded-corner bg-well'>
      <div className='flex items-center'>
        <button
          type='button'
          aria-expanded={open}
          onClick={onToggle}
          className='flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 rounded-corner border-0 bg-transparent px-3 py-2 text-left text-ink'>
          <Icon
            name={ICON[transfer.kind]}
            size={14}
            className='flex-none text-accent'
          />
          <span className='min-w-0 flex-1'>
            <b className='block truncate text-body font-semibold'>
              {what} · {label}
            </b>
            <span className='block truncate text-micro text-ink-3'>
              {when}
              {counts ? ` · ${counts}` : ''}
            </span>
          </span>
          <span className={`flex-none text-micro font-semibold ${tone}`}>{word}</span>
          <svg
            aria-hidden='true'
            viewBox='0 0 16 16'
            className={`h-3.5 w-3.5 flex-none text-ink-3 transition-transform duration-150 ${open ? 'rotate-180' : ''}`}
            fill='none'
            stroke='currentColor'
            strokeWidth='1.8'
            strokeLinecap='round'
            strokeLinejoin='round'>
            <path d='M4 6l4 4 4-4' />
          </svg>
        </button>
        <button
          type='button'
          aria-label={t`Forget ${what} · ${label}`}
          title={t`Forget this one — nothing that was sent or copied is touched`}
          onClick={onForget}
          className='mr-1.5 grid size-7 flex-none place-items-center rounded-corner border-0 bg-transparent p-0 text-ink-3 hover:bg-line hover:text-ink'>
          <Icon
            name='close'
            size={13}
          />
        </button>
      </div>
      {open && (
        <div className='flex flex-col gap-1.5 px-3 pb-3'>
          {reason && (
            <div className='flex flex-col gap-1'>
              <p className='m-0 text-small text-bin'>{reason.split('\n')[0]}</p>
              {reason.includes('\n') && (
                <p className='m-0 font-mono text-micro break-all text-ink-3'>
                  {reason.slice(reason.indexOf('\n') + 1)}
                </p>
              )}
            </div>
          )}
          {transfer.items.length > 0 ? (
            <ProgressRows
              rows={rowsOf(transfer, dsmHost)}
              doing={t`Sending`}
              opened
            />
          ) : (
            <p className='m-0 text-small text-ink-3'>
              {plural(transfer.passedOver ?? 0, {
                one: 'Nothing was done: # was there already.',
                other: 'Nothing was done: # were there already.'
              })}
            </p>
          )}
          {more > 0 && (
            <p className='m-0 text-micro text-ink-3'>
              {plural(more, {
                one: '… and # more, not listed here.',
                other: '… and # more, not listed here.'
              })}
            </p>
          )}
        </div>
      )}
    </li>
  )
}

const TransfersPanel = ({
  stamp,
  dsmHost,
  onClose
}: {
  stamp: string
  dsmHost?: string | null
  onClose: () => void
}) => {
  const { data, problem, change } = useLoaded({
    load: () => routingEngine.loader({ url: '/api/transfers' }),
    schema: transfersFileSchema,
    failed: t`What was sent and copied could not be read.`,
    stamp
  })
  const transfers = data?.transfers
  const [chosen, setChosen] = useState<string | null>()
  const opened = chosen === undefined ? transfers?.[0]?.id : chosen
  const [refused, setRefused] = useState<string | null>(null)
  const forget = async (which: { remove: string } | { clear: true }) => {
    const answer = await routingEngine
      .action({ url: '/api/transfers', actionArgs: which })
      .catch(() => null)
    const left = transfersFileSchema.safeParse(answer).data
    if (left) change(() => left)
    setRefused(left ? null : whyNot(answer, t`Request failed`))
  }
  const trouble = refused ?? problem
  return (
    <aside
      aria-label={t`Transfers`}
      className='flex max-h-[min(78vh,720px)] w-[min(560px,calc(100vw-2rem))] flex-col gap-2 rounded-corner bg-pane px-4 py-3.5 text-ink shadow-float'>
      <div className='flex items-center gap-2'>
        <Icon
          name='upload'
          size={15}
          className='text-accent'
        />
        <b className='min-w-0 flex-1 truncate font-display text-title font-bold tracking-title'>
          {t`Transfers`}
        </b>
        {transfers && transfers.length > 0 && (
          <Mini
            title={t`Forget what is listed here — nothing that was sent or copied is touched`}
            onClick={() => void forget({ clear: true })}>
            {t`Clear`}
          </Mini>
        )}
        <button
          type='button'
          aria-label={t`Close`}
          title={t`Close`}
          onClick={onClose}
          className='tool-button'>
          <Icon
            name='close'
            size={13}
          />
        </button>
      </div>
      <RunningNow />
      {trouble && <Problem>{trouble}</Problem>}
      {!transfers ? (
        !trouble && <p className='m-0 text-body text-ink-3'>{t`Looking…`}</p>
      ) : transfers.length === 0 ? (
        <p className='m-0 rounded-corner border border-dashed border-line-strong px-3 py-4 text-center text-body text-ink-3'>
          {t`Nothing has been sent or copied yet — each upload, drop and camera copy is listed here once it is done.`}
        </p>
      ) : (
        <ol className='m-0 flex min-h-0 flex-1 list-none flex-col gap-1.5 overflow-y-auto p-0'>
          {transfers.map((transfer) => (
            <Entry
              key={transfer.id}
              transfer={transfer}
              dsmHost={dsmHost}
              open={opened === transfer.id}
              onToggle={() => setChosen(opened === transfer.id ? null : transfer.id)}
              onForget={() => void forget({ remove: transfer.id })}
            />
          ))}
        </ol>
      )}
    </aside>
  )
}

export { TransfersPanel }
