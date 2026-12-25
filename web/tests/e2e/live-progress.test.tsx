import { createElement, useState } from 'react'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { render } from 'vitest-browser-react'
import { page } from 'vitest/browser'

import type { LiveEvent, ManifestFile } from '@skydock/scripts'
import { FileList } from '../../app/components/file-list'
import { NOTHING, withEvent } from '../../app/helpers/board'
import type { Board } from '../../app/helpers/board'
import { useLiveProgress } from '../../app/hooks/useLiveProgress'


const clip = (id: string): ManifestFile => ({
  id,
  path: `/o/${id}.MP4`,
  filename: `${id}.MP4`,
  size: 1,
  mtime: 1_785_000_000
})

let stream: { onmessage: ((message: { data: string }) => void) | null } | null
const says = (event: LiveEvent) => stream?.onmessage?.({ data: JSON.stringify(event) })

type Work = 'process' | 'proxy' | 'moments'
const working = { kind: 'job', label: '', stage: 'working', done: 0, total: 1 } as const
const saysOf = (type: Work, key: string, part: number) =>
  says({ ...working, id: type, type, row: { key, at: 'now', part } })
const saysDone = (type: Work, key: string) => says({ ...working, id: type, type, row: { key, at: 'done' } })

beforeEach(() => {
  stream = null
  vi.stubGlobal(
    'EventSource',
    class {
      onmessage: ((message: { data: string }) => void) | null = null
      close = () => {}
      constructor() {
        stream = this
      }
    }
  )
})

afterEach(() => vi.unstubAllGlobals())

const Files = ({ shape }: { shape: 'rows' | 'grid' }) => {
  const [{ looseFiles, proxies }, setBoard] = useState<Board>({
    ...NOTHING,
    looseFiles: [clip('a'), clip('b')],
    proxies: { '/o/a.MP4': { state: 'none', play: '/o/a.MP4' } }
  })
  useLiveProgress((event) => setBoard((now) => withEvent(now, event)))
  return createElement(FileList, {
    files: looseFiles,
    kind: 'all',
    shape,
    picked: [],
    statusContext: () => ({}),
    proxies,
    onFile: () => {},
    onPick: () => {},
    onOpen: () => {},
    previewed: null,
    offGap: new Set<string>(),
    onDragFile: () => {},
    sortKey: (file: ManifestFile) => file.filename,
    deliveredName: () => null
  })
}

const bar = (name: string) => page.getByRole('progressbar', { name })

describe('a file being processed', () => {
  test('shows how far through it is, on the file, and moves as it goes', async () => {
    await render(createElement(Files, { shape: 'rows' }))
    await expect.element(page.getByRole('progressbar')).not.toBeInTheDocument()

    saysOf('process', 'a', 0.4)
    await expect.element(bar('Processing a.MP4')).toHaveAttribute('aria-valuenow', '40')

    saysOf('process', 'a', 0.85)
    await expect.element(bar('Processing a.MP4')).toHaveAttribute('aria-valuenow', '85')
    expect(page.getByRole('progressbar').elements()).toHaveLength(1)
  })

  test('goes back to saying what the file is once the work ends', async () => {
    await render(createElement(Files, { shape: 'rows' }))
    saysOf('process', 'a', 0.4)
    await expect.element(bar('Processing a.MP4')).toBeInTheDocument()

    saysDone('process', 'a')

    await expect.element(page.getByRole('progressbar')).not.toBeInTheDocument()
  })

  test('shows on a thumbnail too', async () => {
    await render(createElement(Files, { shape: 'grid' }))

    saysOf('process', 'b', 0.12)

    await expect.element(bar('Processing b.MP4')).toHaveAttribute('aria-valuenow', '12')
  })
})

describe('a proxy being made', () => {
  test('shows how far through it is, then flags the clip the moment it lands', async () => {
    await render(createElement(Files, { shape: 'rows' }))
    await expect.element(page.getByText('no proxy')).toBeInTheDocument()

    saysOf('proxy', 'a', 0.55)
    await expect.element(bar('Proxy a.MP4')).toHaveAttribute('aria-valuenow', '55')

    saysDone('proxy', 'a')
    says({ kind: 'proxy', path: '/o/a.MP4', fact: { state: 'ready', play: '/p/a.mp4' } })

    await expect.element(page.getByRole('progressbar')).not.toBeInTheDocument()
    await expect.element(page.getByText('no proxy')).not.toBeInTheDocument()
  })
})

describe('the jump in a clip being found', () => {
  test('shows on the file, and moves as it goes', async () => {
    await render(createElement(Files, { shape: 'rows' }))

    saysOf('moments', 'a', 0.3)
    await expect.element(bar('Finding the jump a.MP4')).toHaveAttribute('aria-valuenow', '30')

    saysOf('moments', 'a', 0.8)
    await expect.element(bar('Finding the jump a.MP4')).toHaveAttribute('aria-valuenow', '80')
  })

  test('shows on a thumbnail too', async () => {
    await render(createElement(Files, { shape: 'grid' }))

    saysOf('moments', 'b', 0.45)

    await expect.element(bar('Finding the jump b.MP4')).toHaveAttribute('aria-valuenow', '45')
  })

  test('is flagged with its exit the moment the jump is found, and left bare when there is none', async () => {
    await render(createElement(Files, { shape: 'rows' }))
    await expect.element(page.getByText(/↓ exit/)).not.toBeInTheDocument()

    says({ kind: 'moments', fileId: 'a', moments: { exit: 38 } })
    says({ kind: 'moments', fileId: 'b', moments: null })

    await expect.element(page.getByText(/↓ exit/)).toBeVisible()
    expect(page.getByText(/↓ exit/).elements()).toHaveLength(1)
  })

  test('leaves the proxy’s bar alone when the jump is found while it is still being made', async () => {
    await render(createElement(Files, { shape: 'rows' }))
    saysOf('proxy', 'a', 0.2)
    saysOf('moments', 'a', 0.6)
    await expect.element(bar('Finding the jump a.MP4')).toBeInTheDocument()

    saysDone('moments', 'a')

    await expect.element(bar('Proxy a.MP4')).toHaveAttribute('aria-valuenow', '20')
  })

  test('gives way to the proxy once the jump is found', async () => {
    await render(createElement(Files, { shape: 'rows' }))
    saysOf('moments', 'a', 0.5)
    await expect.element(bar('Finding the jump a.MP4')).toBeInTheDocument()

    saysDone('moments', 'a')
    saysOf('proxy', 'a', 0.05)

    await expect.element(bar('Proxy a.MP4')).toHaveAttribute('aria-valuenow', '5')
    await expect.element(bar('Finding the jump a.MP4')).not.toBeInTheDocument()
  })
})
