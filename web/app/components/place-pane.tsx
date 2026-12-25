import { droppedIn, fromComputer } from '../helpers/import'
import type { Dropped } from '../helpers/import'

const PlacePane = ({
  label,
  head,
  note,
  onImport,
  children
}: {
  label: string
  head: React.ReactNode
  note?: React.ReactNode
  onImport?: (list: Dropped[]) => void
  children: React.ReactNode
}) => (
  <section
    aria-label={label}
    onDragOver={(e) => {
      if (onImport && fromComputer(e)) e.preventDefault()
    }}
    onDrop={(e) => {
      const carried = onImport && fromComputer(e) ? droppedIn(e) : []
      if (carried.length === 0) return
      e.preventDefault()
      e.stopPropagation()
      onImport?.(carried)
    }}
    className='flex min-h-0 min-w-0 flex-col overflow-hidden rounded-b-corner isle-pane max-desk:rounded-corner desk:rounded-b-none desk:col-start-3 desk:row-start-2'>
    {head}
    <div className='flex flex-col gap-2.5 px-7 pt-0.5 empty:hidden'>{note}</div>
    <div className='flex-1 overflow-y-auto px-7 pt-1.5 pb-10'>{children}</div>
  </section>
)

export { PlacePane }
