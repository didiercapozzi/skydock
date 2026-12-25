import { createElement } from 'react'
import { createRoutesStub } from 'react-router'
import { afterEach, describe, expect, test, vi } from 'vitest'
import { render } from 'vitest-browser-react'
import { page, userEvent } from 'vitest/browser'

import Board from '../../app/routes/board'
import { boardRoute } from './board-route'

const emptyBoard = {
  groups: [],
  looseFiles: [],
  destinations: [],
  outputs: {},
  remote: null,
  hasManifest: true,
  nas: { connected: false, hostname: null }
}

const renderBoard = async () => {
  const Stub = createRoutesStub([
    boardRoute(() => emptyBoard),
    { path: '/api/manifest', action: async () => ({ ok: true }) },
    { path: '/api/nas', action: async () => ({ ok: true }) }
  ])
  return render(createElement(Stub, { initialEntries: ['/'] }))
}

afterEach(() => vi.unstubAllGlobals())

describe('connecting to the storage', () => {
  test('offers to connect while no session exists', async () => {
    await renderBoard()
    await expect.element(page.getByRole('button', { name: 'Connect the storage' })).toBeInTheDocument()
  })

  test('Connect opens the login', async () => {
    await renderBoard()
    await userEvent.click(page.getByRole('button', { name: 'Connect the storage' }))
    await expect.element(page.getByText('Connect to the storage')).toBeInTheDocument()
    await expect.element(page.getByRole('textbox', { name: 'Storage address' })).toBeInTheDocument()
    await expect.element(page.getByRole('textbox', { name: 'Username' })).toBeInTheDocument()
    await expect.element(page.getByRole('textbox', { name: 'Password' })).toBeInTheDocument()
  })

  test('Cancel closes the login', async () => {
    await renderBoard()
    await userEvent.click(page.getByRole('button', { name: 'Connect the storage' }))
    await expect.element(page.getByText('Connect to the storage')).toBeInTheDocument()
    await userEvent.click(page.getByText('Cancel'))
    await expect.poll(() => document.querySelector('[data-connection-dialog]') === null).toBe(true)
  })
})

describe('a storage slow to answer when the board opens', () => {
  test('is waited for, and never said to be disconnected meanwhile', async () => {
    let answers = (_: unknown) => {}
    vi.stubGlobal('fetch', (url: string) =>
      new Promise((told) => {
        if (url === '/api/nas') answers = (nas) => told(Response.json({ nas }))
      })
    )
    const Stub = createRoutesStub([
      boardRoute(() => ({ ...emptyBoard, nas: undefined })),
      { path: '/api/manifest', action: async () => ({ ok: true }) }
    ])
    await render(createElement(Stub, { initialEntries: ['/'] }))
    await expect.element(page.getByRole('button', { name: 'Checking the storage…' })).toBeVisible()
    await expect.element(page.getByRole('button', { name: 'Connect the storage' })).not.toBeInTheDocument()

    answers({ connected: true, hostname: 'https://nas.local:5001', username: 'admin' })

    await expect.element(page.getByTitle(/^Connected to/)).toBeVisible()
  })
})

describe('once the storage is connected', () => {
  const login = async (nas: (body: Record<string, unknown>) => unknown) => {
    const Stub = createRoutesStub([
      boardRoute(() => ({ ...emptyBoard, destinations: [{ name: 'Yverdon' }] })),
      { path: '/api/manifest', action: async () => ({ ok: true }) },
      { path: '/api/storage-folder', loader: () => ({ ok: true, dir: '/', files: [] }) },
      { path: '/api/remote-files', loader: () => ({ ok: false, reason: 'test' }) },
      {
        path: '/api/nas',
        action: async ({ request }) => {
          const body = (await request.json()) as Record<string, unknown>
          return body.intent === 'connect'
            ? { connected: true, hostname: 'https://nas.local:5001', username: 'admin' }
            : nas(body)
        }
      }
    ])
    await render(createElement(Stub, { initialEntries: ['/dropzone/Yverdon'] }))
    await userEvent.click(page.getByRole('button', { name: 'Connect the storage' }))
    await userEvent.fill(page.getByRole('textbox', { name: 'Storage address' }), 'https://nas.local:5001')
    await userEvent.fill(page.getByRole('textbox', { name: 'Username' }), 'admin')
    await userEvent.fill(page.getByRole('textbox', { name: 'Password' }), 'secret')
    await userEvent.click(page.getByRole('button', { name: 'Connect', exact: true }))
    await expect.element(page.getByTitle(/^Connected to/)).toBeVisible()
  }

  test('the keys of the board work again', async () => {
    await login(() => ({ ok: true }))

    await userEvent.keyboard('?')

    await expect.element(page.getByRole('dialog', { name: 'Keyboard shortcuts' })).toBeVisible()
  })

  test('the question about disconnecting goes away with the connection', async () => {
    let answers = () => {}
    await login(() => new Promise((told) => (answers = () => told({ connected: false }))))
    const question = page.getByRole('dialog', { name: 'Disconnect the storage' })
    const ask = page.getByRole('button', { name: 'Disconnect the storage' })
    await userEvent.click(ask)
    await userEvent.click(page.getByRole('button', { name: 'Disconnect', exact: true }))
    await userEvent.click(ask)
    await expect.element(question).toBeVisible()

    answers()

    await expect.element(page.getByRole('button', { name: 'Connect the storage' })).toBeVisible()
    await expect.element(question).not.toBeInTheDocument()
  })

  test('a folder that could not be made leaves the folders listed, with the reason', async () => {
    await login((body) =>
      body.intent === 'list-folder'
        ? { folders: [{ name: 'Tandems', path: '/Tandems' }] }
        : { success: false, status: 422, globalErrors: ['You may not write there.'] }
    )
    await userEvent.click(page.getByRole('button', { name: 'Choose…' }))
    await expect.element(page.getByText('Tandems')).toBeVisible()

    await userEvent.click(page.getByRole('button', { name: '+ New folder' }))
    await userEvent.fill(page.getByRole('textbox', { name: 'New folder name' }), 'Boogie')
    await userEvent.click(page.getByRole('button', { name: 'Create', exact: true }))

    await expect.element(page.getByText('You may not write there.')).toBeVisible()
    await expect.element(page.getByText('Tandems')).toBeVisible()
  })
})

describe('connecting to the storage — 2-step verification', () => {
  test('asks for the code when the storage wants one, and connects with it', async () => {
    const sent: Record<string, unknown>[] = []
    const Stub = createRoutesStub([
      boardRoute(() => emptyBoard),
      { path: '/api/manifest', action: async () => ({ ok: true }) },
      {
        path: '/api/nas',
        action: async ({ request }) => {
          const body = (await request.json()) as Record<string, unknown>
          sent.push(body)
          return body.otp
            ? { connected: true, hostname: 'https://nas.local:5001', username: 'admin' }
            : {
                success: false,
                status: 422,
                fieldErrors: {
                  otp: 'This account uses 2-step verification — enter the 6-digit code from your authenticator app.'
                }
              }
        }
      }
    ])
    await render(createElement(Stub, { initialEntries: ['/'] }))
    await userEvent.click(page.getByRole('button', { name: 'Connect the storage' }))
    await userEvent.fill(page.getByRole('textbox', { name: 'Storage address' }), 'https://nas.local:5001')
    await userEvent.fill(page.getByRole('textbox', { name: 'Username' }), 'admin')
    await userEvent.fill(page.getByRole('textbox', { name: 'Password' }), 'secret')
    await userEvent.click(page.getByRole('button', { name: 'Connect', exact: true }))

    const code = page.getByRole('textbox', { name: '2-step verification code' })
    await expect.element(code).toBeVisible()
    await expect.element(page.getByText(/uses 2-step verification/)).toBeVisible()

    await userEvent.fill(code, '123456')
    await userEvent.click(page.getByRole('button', { name: 'Connect', exact: true }))

    await expect.poll(() => sent.at(-1)).toMatchObject({ intent: 'connect', user: 'admin', otp: '123456' })
    await expect.poll(() => document.querySelector('[data-connection-dialog]') === null).toBe(true)
  })
})
