import { t } from '@lingui/core/macro'
import { useDeferredValue, useEffect, useRef, useState } from 'react'
import { SHORTEST_SEARCH } from '../helpers/boardFacts'
import { Icon } from './icons'

type Found = { key: string; label: string; where: string; go: () => void }

const FindAnything = ({ find }: { find: (query: string) => Found[] }) => {
  const [query, setQuery] = useState('')
  const asked = useDeferredValue(query)
  const found = find(asked)
  const looking = asked.trim().length >= SHORTEST_SEARCH
  const box = useRef<HTMLInputElement | null>(null)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'f') return
      e.preventDefault()
      box.current?.focus()
      box.current?.select()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
  const go = (one: Found | undefined) => {
    if (!one) return
    setQuery('')
    one.go()
  }
  return (
    <div className='relative'>
      <label className='flex h-9 w-82.5 items-center gap-2.5 rounded-corner bg-pane/70 px-3 text-ink-3'>
        <Icon name='search' />
        <input
          ref={box}
          type='search'
          value={query}
          aria-label={t`Find anything`}
          placeholder={t`Find anything`}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') go(find(query)[0])
            if (e.key === 'Escape') setQuery('')
          }}
          className='bare-input'
        />
        <kbd className='rounded-corner bg-pane px-1.75 py-0.5 font-sans text-micro leading-normal font-semibold text-ink-3 shadow-soft'>
          Ctrl F
        </kbd>
      </label>
      {looking && (
        <ul
          aria-label={t`Found`}
          className='absolute top-full right-0 z-50 m-0 mt-1.5 flex max-h-[60vh] w-[min(340px,calc(100vw-2rem))] list-none flex-col overflow-y-auto rounded-corner bg-pane p-1.5 shadow-float'>
          {found.length === 0 ? (
            <li className='px-2 py-1.5 text-body text-ink-3'>{t`Nothing by that name`}</li>
          ) : (
            found.map((one) => (
              <li key={one.key}>
                <button
                  type='button'
                  onClick={() => go(one)}
                  className='flex w-full items-baseline gap-2 rounded-corner px-2 py-1.5 text-left text-body hover:bg-well'>
                  <span className='min-w-0 flex-1 truncate text-ink'>{one.label}</span>
                  <span className='flex-none text-micro text-ink-3'>{one.where}</span>
                </button>
              </li>
            ))
          )}
        </ul>
      )}
    </div>
  )
}

export { FindAnything }
export type { Found }
