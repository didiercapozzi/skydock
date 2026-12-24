import { t } from '@lingui/core/macro'
import { useEffect, useEffectEvent, useState } from 'react'
import { z } from 'zod'
import { refusalOf } from '../../../packages/ui/forms'
import { useSafeFetcher } from '../helpers/routing'
import { Go, Mini } from './buttons'
import { ERROR, INPUT, Modal, Spacer } from './modal'

const foldersSchema = z.object({
  folders: z.array(z.object({ name: z.string(), path: z.string() }))
})

const NasFolderBrowser = ({
  onSelect,
  onClose,
  initialPath,
  title
}: {
  onSelect: (path: string) => void
  onClose: () => void
  initialPath?: string
  title: string
}) => {
  const storage = useSafeFetcher('/api/nas')
  const [listed, setListed] = useState<{
    path: string
    folders?: z.infer<typeof foldersSchema>['folders']
  }>({ path: initialPath ?? '/' })
  const [problem, setProblem] = useState<string | null>(null)
  const [selected, setSelected] = useState(initialPath)
  const [newName, setNewName] = useState<string | null>(null)
  const { path, folders } = listed

  const list = (at: string, create?: string) =>
    storage
      .submit(
        create
          ? { intent: 'create-folder', path: at, name: create }
          : { intent: 'list-folder', path: at }
      )
      .then((answer) => {
        const found = foldersSchema.safeParse(answer).data
        if (found) setListed({ path: at, folders: found.folders })
        setProblem(found ? null : refusalOf(answer, t`Request failed`))
        return Boolean(found)
      })
  const create = async () => {
    const name = newName?.trim()
    if (name && (await list(path, name))) setNewName(null)
  }

  const listFirst = useEffectEvent(() => void list(path))
  useEffect(() => listFirst(), [])

  const parts = path.split('/').filter(Boolean)
  const upTo = (count: number) => `/${parts.slice(0, count).join('/')}`

  return (
    <Modal
      data-nas-folder-dialog='true'
      label={title}
      title={title}
      onClose={onClose}
      footer={
        <>
          <Mini onClick={() => setNewName(newName === null ? '' : null)}>
            {newName === null ? t`+ New folder` : t`Cancel`}
          </Mini>
          <Spacer />
          <Mini onClick={onClose}>{t`Cancel`}</Mini>
          <Go
            disabled={!selected}
            onClick={() => selected && onSelect(selected)}>
            {t`Use this folder`}
          </Go>
        </>
      }>
      <div className='flex flex-wrap items-center gap-1 font-mono text-micro'>
        <button
          type='button'
          onClick={() => void list('/')}
          className='border-0 bg-transparent px-0.5 text-micro text-accent underline'>
          {t`Shares`}
        </button>
        {parts.map((part, at) => (
          <span
            key={upTo(at + 1)}
            className='flex items-center gap-1'>
            <span className='text-ink-3'>/</span>
            <button
              type='button'
              onClick={() => void list(upTo(at + 1))}
              className='border-0 bg-transparent px-0.5 text-micro text-accent underline'>
              {part}
            </button>
          </span>
        ))}
      </div>

      {problem && <div className={ERROR}>{problem}</div>}

      {newName !== null && (
        <div className='flex gap-1.5'>
          <input
            type='text'
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder={t`Folder name`}
            aria-label={t`New folder name`}
            autoFocus
            className={`flex-1 ${INPUT}`}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void create()
            }}
          />
          <Mini
            disabled={!newName.trim()}
            onClick={() => void create()}>
            {t`Create`}
          </Mini>
        </div>
      )}

      <div className='max-h-65 overflow-auto rounded-corner border border-line-2'>
        {parts.length > 0 && (
          <button
            type='button'
            onClick={() => void list(upTo(parts.length - 1))}
            className='flex w-full items-center gap-2 border-0 border-b border-line-2 bg-transparent px-2.75 py-1.75 text-left text-body text-ink-2 hover:bg-line-2'>
            <span aria-hidden='true'>↰</span>
            <span className='truncate'>{upTo(parts.length - 1)}</span>
          </button>
        )}
        {!folders && storage.busy ? (
          <div className='px-4 py-4 text-center text-body text-ink-3'>{t`Loading…`}</div>
        ) : folders && folders.length > 0 ? (
          folders.map((child) => (
            <button
              key={child.path}
              type='button'
              aria-selected={selected === child.path}
              onClick={() => setSelected(child.path)}
              onDoubleClick={() => void list(child.path)}
              className={`flex w-full items-center gap-2 border-0 border-b border-line-2 px-2.75 py-1.75 text-left text-body last:border-b-0 ${
                selected === child.path
                  ? 'bg-accent-soft font-semibold text-accent'
                  : 'bg-transparent hover:bg-line-2'
              }`}>
              <span aria-hidden='true'>▸</span>
              <span className='truncate'>{child.name}</span>
            </button>
          ))
        ) : (
          folders && (
            <div className='px-4 py-4 text-center text-body text-ink-3'>
              {t`No folders in here. Make one, or use this folder as it is.`}
            </div>
          )
        )}
      </div>

      <span className='text-small text-ink-2'>
        {t`Click to choose, double-click to open. Nothing is guessed: a dropzone with no folder is asked for one rather than filed somewhere sensible-looking.`}
      </span>
    </Modal>
  )
}

export { NasFolderBrowser }
