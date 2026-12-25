import { createElement } from 'react'
import { afterEach, describe, expect, test, vi } from 'vitest'
import { render } from 'vitest-browser-react'
import { page, userEvent } from 'vitest/browser'
import { JobsPanel } from '../../app/components/jobs-panel'
import { RunningNow } from '../../app/components/running-now'
import { liveJobs } from '../../app/hooks/liveStore'
import type { Job } from '../../app/hooks/liveStore'


const GB = 1024 ** 3

const put = (job: Partial<Job> & Pick<Job, 'type'>) =>
  liveJobs.update(() => ({
    one: { id: 'one', label: '', stage: 'working', done: 0, total: 1, rows: [], ...job }
  }))

const realFetch = globalThis.fetch

afterEach(() => {
  liveJobs.update(() => ({}))
  vi.stubGlobal('fetch', realFetch)
})

describe('a file being brought back from the storage', () => {
  test('is shown going, with its name and how far through it is', async () => {
    put({
      type: 'bring',
      rows: [
        {
          key: 'a',
          name: 'yverdon_20260927_120500.mp4',
          size: 527_000_000,
          at: 'now',
          part: 0.4
        }
      ]
    })
    await render(createElement(JobsPanel))

    await expect.element(page.getByText('Bringing back from the storage')).toBeVisible()
    await expect.element(page.getByText('yverdon_20260927_120500.mp4')).toBeVisible()
    await expect
      .element(page.getByRole('progressbar', { name: 'Fetching yverdon_20260927_120500.mp4' }))
      .toBeVisible()
  })

  test('says why it failed, and can be put away', async () => {
    put({
      type: 'bring',
      stage: 'failed',
      reason: 'The storage answered 404 for /x/a.mp4.',
      rows: [{ key: 'a', name: 'a.mp4', size: 10, at: 'failed' }]
    })
    await render(createElement(JobsPanel))

    await expect.element(page.getByText('The storage answered 404 for /x/a.mp4.')).toBeVisible()
    await userEvent.click(page.getByRole('button', { name: 'Dismiss' }))
    await expect.element(page.getByText('Bringing back from the storage')).not.toBeInTheDocument()
  })
})

describe('files being deleted off a camera', () => {
  test('moves the whole bar with every file, says how big each is, and puts what has gone first, as moved to the bin', async () => {
    put({
      type: 'camera-delete',
      total: 4,
      rows: [
        { key: '/cam/DCIM/A.MP4', name: 'A.MP4', size: GB, at: 'now', part: 0.2, phase: 'checking' },
        { key: '/cam/DCIM/B.MP4', name: 'B.MP4', size: GB, at: 'now', part: 0.5, phase: 'checked' },
        { key: '/cam/DCIM/C.MP4', name: 'C.MP4', size: GB, at: 'later', part: 0, phase: 'checking' },
        { key: '/cam/DCIM/D.MP4', name: 'D.MP4', size: GB, at: 'done', phase: 'done' }
      ]
    })
    await render(createElement(JobsPanel))

    await expect
      .element(page.getByRole('progressbar', { name: 'Deleted from the camera' }))
      .toHaveAttribute('aria-valuenow', '43')
    await expect.element(page.getByText('20% of 1.0 GB')).toBeVisible()
    await expect.element(page.getByText('C.MP4')).toBeVisible()
    await expect
      .poll(() => page.getByRole('listitem').elements()[0]?.textContent ?? '')
      .toContain('D.MP4')
    await expect
      .poll(() => page.getByRole('listitem').elements()[0]?.textContent ?? '')
      .toContain('moved to the bin')
  })
})

describe('freeing a montage', () => {
  test('says what it is checking, and the reason it was refused until it is put away', async () => {
    put({ type: 'free', label: 'Luc Favre', stage: 'checking', name: 'luc.mp4', total: 5 })
    await render(createElement(JobsPanel))
    await expect.element(page.getByText('Freeing Luc Favre')).toBeVisible()
    await expect.element(page.getByText('luc.mp4')).toBeVisible()

    put({
      type: 'free',
      label: 'Luc Favre',
      stage: 'failed',
      reason: 'luc.mp4 on the storage is not the file that was sent.'
    })
    await expect
      .element(page.getByText('luc.mp4 on the storage is not the file that was sent.'))
      .toBeVisible()
  })
})

describe('an upload going', () => {
  const sending: Parameters<typeof put>[0] = {
    type: 'upload',
    label: 'Luc Favre',
    phase: 'uploading',
    done: 1,
    total: 2,
    rows: [
      {
        key: 'zip',
        name: 'luc_favre.full.zip',
        size: 16 * GB,
        to: '/Backup/luc-favre',
        at: 'done',
        phase: 'sent'
      },
      {
        key: 'film',
        name: 'luc_favre.mp4',
        size: 3 * GB,
        to: '/SkyDock/Tandems/luc-favre',
        at: 'now',
        part: 1 / 3,
        phase: 'sending'
      },
      {
        key: 'photo',
        name: 'G0010003.JPG',
        size: 5 * 1024 ** 2,
        to: '/SkyDock/Tandems/luc-favre/photos',
        at: 'skipped',
        phase: 'there'
      }
    ]
  }
  const panel = () => page.getByRole('complementary', { name: 'Uploading Luc Favre' })
  const renderUpload = async (intents: string[] = []) => {
    put(sending)
    vi.stubGlobal('fetch', async (url: string | URL | Request, init?: RequestInit) => {
      if (!String(url instanceof Request ? url.url : url).includes('/api/manifest'))
        return realFetch(url, init)
      intents.push((JSON.parse(String(init?.body)) as { intent: string }).intent)
      return Response.json({ ok: true })
    })
    await render(createElement(JobsPanel, { dsmHost: 'nas.local' }))
  }

  test('is shown with every item and where it has got to', async () => {
    await renderUpload()

    await expect.element(panel()).toBeVisible()
    await expect.element(panel().getByText('luc_favre.full.zip')).toBeVisible()
    await expect
      .element(panel().getByRole('progressbar', { name: 'Sending luc_favre.mp4' }))
      .toBeVisible()
    await expect.element(panel().getByText('already uploaded — not sent again')).toBeVisible()
  })

  test('offers Open in DSM only on what is up there already, not on what is going', async () => {
    await renderUpload()
    await expect.element(panel()).toBeVisible()

    await expect.element(panel().getByRole('link', { name: 'Open in DSM' }).first()).toBeVisible()
    expect(panel().getByRole('link', { name: 'Open in DSM' }).elements()).toHaveLength(2)
  })

  test('opens out to show each item whole, where it goes, and closes again', async () => {
    await renderUpload()
    await expect.element(panel()).toBeVisible()
    const small = panel().element().getBoundingClientRect().width
    await expect
      .element(panel().getByText('/SkyDock/Tandems/luc-favre/luc_favre.mp4'))
      .not.toBeInTheDocument()

    await userEvent.click(panel().getByRole('button', { name: 'Open it out to see more' }))

    await expect
      .element(panel().getByText('/SkyDock/Tandems/luc-favre/luc_favre.mp4'))
      .toBeVisible()
    expect(panel().element().getBoundingClientRect().width).toBeGreaterThan(small * 1.8)

    await userEvent.click(panel().getByRole('button', { name: 'Make it small again' }))
    expect(panel().element().getBoundingClientRect().width).toBeLessThan(small * 1.2)
  })

  test('can be cancelled at any moment', async () => {
    const intents: string[] = []
    await renderUpload(intents)

    await userEvent.click(panel().getByRole('button', { name: 'Cancel' }))

    await expect.poll(() => intents).toContain('cancel-upload')
    await expect.element(panel().getByRole('button', { name: 'Cancelling…' })).toBeDisabled()
  })
})

describe('a panel in the corner', () => {
  const upload: Parameters<typeof put>[0] = {
    type: 'upload',
    label: 'Luc Favre',
    phase: 'uploading',
    done: 1,
    total: 2,
    rows: [
      { key: 'photo', name: 'a.jpg', size: GB, at: 'done', phase: 'sent' },
      { key: 'film', name: 'luc.mp4', size: 9 * GB, at: 'now', part: 1 / 3, phase: 'sending' }
    ]
  }

  test('fills the whole bar of an upload by the bytes sent, as Transfers does', async () => {
    put(upload)
    await render(createElement(JobsPanel))
    await render(createElement(RunningNow))

    await expect
      .element(page.getByRole('progressbar', { name: 'Uploaded of Luc Favre' }))
      .toHaveAttribute('aria-valuenow', '40')
    await expect
      .element(page.getByRole('progressbar', { name: 'Uploading Luc Favre' }))
      .toHaveAttribute('aria-valuenow', '40')
  })

  test('folded, says how far it has got even when it lists no file', async () => {
    put({ type: 'free', label: 'Luc Favre', stage: 'working', name: 'luc.mp4', done: 3, total: 12 })
    await render(createElement(JobsPanel))

    await userEvent.click(page.getByRole('button', { name: 'Hide the list' }))

    await expect.element(page.getByText('3/12')).toBeVisible()
  })

  test('offers to cancel again when it could not be cancelled', async () => {
    put(upload)
    vi.stubGlobal('fetch', async (url: string | URL | Request, init?: RequestInit) =>
      String(url instanceof Request ? url.url : url).includes('/api/manifest')
        ? new Response('gone', { status: 502 })
        : realFetch(url, init)
    )
    await render(createElement(JobsPanel))

    await userEvent.click(page.getByRole('button', { name: 'Cancel' }))

    await expect.element(page.getByRole('button', { name: 'Cancel', exact: true })).toBeEnabled()
  })
})

describe('a film being rendered', () => {
  test('can be cancelled at any moment', async () => {
    const intents: string[] = []
    put({
      type: 'render',
      label: 'Luc Favre',
      phase: 'working',
      done: 0,
      total: 1,
      rows: [{ key: 'film', name: 'luc_favre.mp4', size: 0, at: 'now', part: 0.3 }]
    })
    vi.stubGlobal('fetch', async (url: string | URL | Request, init?: RequestInit) => {
      if (!String(url instanceof Request ? url.url : url).includes('/api/manifest'))
        return realFetch(url, init)
      intents.push((JSON.parse(String(init?.body)) as { intent: string }).intent)
      return Response.json({ ok: true })
    })
    await render(createElement(JobsPanel, { dsmHost: 'nas.local' }))

    await userEvent.click(page.getByRole('button', { name: 'Cancel' }))

    await expect.poll(() => intents).toContain('cancel-render')
    await expect.element(page.getByRole('button', { name: 'Cancelling…' })).toBeDisabled()
  })
})

const sentTo = (bodies: Record<string, unknown>[]) =>
  vi.stubGlobal('fetch', async (url: string | URL | Request, init?: RequestInit) => {
    if (!String(url instanceof Request ? url.url : url).includes('/api/manifest'))
      return realFetch(url, init)
    bodies.push(JSON.parse(String(init?.body)) as Record<string, unknown>)
    return Response.json({ ok: true })
  })

describe('cancelling one task among several', () => {
  test('a film’s Cancel stops that montage’s render, named by its jump', async () => {
    const bodies: Record<string, unknown>[] = []
    put({ type: 'render', label: 'Marie Rochat', groupIds: ['g2'], destinations: [] })
    sentTo(bodies)
    await render(createElement(JobsPanel))

    await userEvent.click(page.getByRole('button', { name: 'Cancel' }))

    await expect
      .poll(() => bodies)
      .toContainEqual({ intent: 'cancel-render', groupId: 'g2' })
  })

  test('processing has a Cancel of its own, which stops that run alone', async () => {
    const bodies: Record<string, unknown>[] = []
    put({ type: 'process', id: 'run-2', groupIds: ['g1'], destinations: [] })
    sentTo(bodies)
    await render(createElement(JobsPanel))

    await userEvent.click(page.getByRole('button', { name: 'Cancel' }))

    await expect
      .poll(() => bodies)
      .toContainEqual({ intent: 'cancel-process', jobId: 'run-2' })
  })

  test('a run of processing waiting its turn says so', async () => {
    put({ type: 'process', phase: 'waiting', groupIds: ['g1'], destinations: [] })
    await render(createElement(JobsPanel))

    await expect
      .element(page.getByText('Waiting for the processing asked for before it — it starts by itself'))
      .toBeVisible()
  })
})

describe('a render going', () => {
  const going = (part: number) =>
    put({
      type: 'render',
      label: 'Luc Favre',
      groupIds: ['g1'],
      rows: [{ key: 'film', name: 'film', size: 0, at: 'now', part }]
    })

  test('says how long is left, once it has been seen going for a while', async () => {
    let now = 1_000_000
    vi.spyOn(Date, 'now').mockImplementation(() => now)
    going(0.1)
    await render(createElement(JobsPanel))
    await expect.element(page.getByText('Rendering Luc Favre’s film')).toBeVisible()
    expect(document.body.textContent).not.toMatch(/min left|s left/)

    now += 20_000
    going(0.3)

    await expect.element(page.getByText(/2 min left/)).toBeVisible()
    vi.restoreAllMocks()
  })

  test('says it for any job that has a percentage, the files being prepared as well', async () => {
    let now = 2_000_000
    vi.spyOn(Date, 'now').mockImplementation(() => now)
    put({ type: 'process', label: 'Luc Favre', done: 1, total: 10 })
    await render(createElement(JobsPanel))
    await expect.element(page.getByText('Preparing the files')).toBeVisible()

    now += 20_000
    put({ type: 'process', label: 'Luc Favre', done: 3, total: 10 })

    await expect.element(page.getByText(/2 min left/)).toBeVisible()
    vi.restoreAllMocks()
  })
})

describe('a file refused while it is added', () => {
  test('says why in the panel, not only in red', async () => {
    const why = 'clip.360 is not a video or a photo SkyDock knows.'
    put({
      type: 'import',
      label: 'clip.360',
      done: 1,
      rows: [{ key: 'a', name: 'clip.360', size: 1000, at: 'failed', note: why }]
    })
    await render(createElement(JobsPanel))

    await expect.element(page.getByText(why, { exact: false })).toBeVisible()
  })
})
