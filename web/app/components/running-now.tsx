import { t } from '@lingui/core/macro'
import { useJobs } from '../hooks/liveStore'
import { Bar } from './bar'
import { looksOf, partOf } from './jobs-panel'
import { Icon } from './icons'
import type { IconName } from './icons'

type Going = { key: string; icon: IconName; label: string; detail: string; part: number }

const RunningNow = () => {
  const going: Going[] = useJobs()
    .filter((job) => job.stage !== 'failed')
    .map((job) => {
      const part = partOf(job)
      const { icon, title } = looksOf(job)
      return {
        key: job.id,
        icon,
        label: title,
        detail: job.type === 'upload' ? `${Math.round(part * 100)}%` : `${job.done}/${job.total}`,
        part
      }
    })
  if (going.length === 0) return null
  return (
    <ul
      aria-label={t`Going now`}
      className='m-0 flex list-none flex-col gap-1.5 p-0'>
      {going.map((work) => (
        <li
          key={work.key}
          className='flex flex-col gap-1.5 rounded-corner bg-accent-soft px-3 py-2'>
          <span className='flex items-center gap-2.5 text-body font-semibold text-accent-ink'>
            <Icon
              name={work.icon}
              size={14}
              className='flex-none'
            />
            <span className='min-w-0 flex-1 truncate'>{work.label}</span>
            <span className='flex-none text-micro tabular-nums'>{work.detail}</span>
          </span>
          <Bar
            part={work.part}
            label={work.label}
            className='h-1.5 bg-line'
          />
        </li>
      ))}
    </ul>
  )
}

export { RunningNow }
