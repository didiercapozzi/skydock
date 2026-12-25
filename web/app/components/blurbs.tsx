import type { ReactNode } from 'react'
import { Icon } from './icons'
import type { IconName } from './icons'

const Problem = ({ children, className = '' }: { children: ReactNode; className?: string }) => (
  <p
    role='alert'
    className={`m-0 rounded-corner bg-local-soft px-3.5 py-2.5 text-body text-local ${className}`}>
    {children}
  </p>
)

const Empty = ({ children, className = '' }: { children: ReactNode; className?: string }) => (
  <p
    className={`m-0 rounded-corner border-2 border-dashed border-line-strong px-3 py-5 text-center text-body text-ink-3 ${className}`}>
    {children}
  </p>
)

const Looking = ({ children, className = '' }: { children: ReactNode; className?: string }) => (
  <p className={`m-0 px-0.5 text-body text-ink-3 ${className}`}>{children}</p>
)

const Note = ({ children }: { children: ReactNode }) => (
  <p className='m-0 rounded-corner bg-local-soft px-2.5 py-2 text-small text-ink-2'>{children}</p>
)

const Aside = ({ icon, children }: { icon: IconName; children: ReactNode }) => (
  <p className='m-0 flex items-center gap-2.5 rounded-corner bg-well px-3 py-2 text-body font-medium text-ink-2'>
    <Icon
      name={icon}
      size={14}
      className='text-ink-3'
    />
    {children}
  </p>
)

export { Aside, Empty, Looking, Note, Problem }
