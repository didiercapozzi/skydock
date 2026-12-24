// @vitest-environment node
import { i18n } from '@lingui/core'
import { ORIGINAL_MISSING } from '@skydock/scripts/client'
import { describe, expect, it } from 'vitest'
import type { ManifestFile, ManifestGroup } from '../../app/components/types'
import {
  jumpProgress,
  lastSent,
  NOTHING,
  withAnswer,
  withEdits,
  withEvent,
  withoutDeadLinks
} from '../../app/helpers/board'
import type { Board } from '../../app/helpers/board'
import { boardFacts } from '../../app/helpers/boardFacts'

i18n.loadAndActivate({ locale: 'en', messages: {} })

const AT = Math.floor(new Date(2026, 7, 1, 10, 0, 0).getTime() / 1000)

const clip = (id: string, over: Partial<ManifestFile> = {}): ManifestFile => ({
  id,
  path: `/o/${id}.MP4`,
  filename: `${id}.MP4`,
  size: 1,
  mtime: AT,
  ...over
})

const jump = (id: string, over: Partial<ManifestGroup> = {}): ManifestGroup => ({
  id,
  label: id,
  day: '01.08.2026',
  files: [clip(`${id}a`), clip(`${id}b`)],
  ...over
})

const montage = (id: string, firstname: string, over: Partial<ManifestGroup> = {}) =>
  jump(id, {
    montageJump: true,
    passenger: { firstname, lastname: firstname && 'Favre' },
    ...over
  })

const board = (over: Partial<Board> = {}): Board => ({ ...NOTHING, hasManifest: true, ...over })

const listing = (at: number) => ({ dirs: [], sizes: {}, at })

const sent = (remotePath: string, at = 1) => ({
  remotePath,
  md5: 'x',
  size: 1,
  localPath: '/o/x',
  at
})

describe('what the board shows once the server has answered', () => {
  it('is what the newest look at the record told, whichever answer lands last', () => {
    const shown = withAnswer(board(), { at: 2, groups: [jump('new')] })

    const after = withAnswer(shown, { at: 1, groups: [jump('old')] })

    expect(after.groups.map(({ id }) => id)).toEqual(['new'])
  })

  it('keeps the newest look at the storage as well, on its own clock', () => {
    const shown = withAnswer(board(), { at: 2, groups: [], remote: listing(20) })

    expect(withAnswer(shown, { at: 3, groups: [], remote: listing(10) }).remote).toEqual(
      listing(20)
    )
    expect(withAnswer(shown, { at: 1, groups: [], remote: listing(30) }).remote).toEqual(
      listing(30)
    )
    expect(withAnswer(shown, { at: 3, groups: [] }).remote).toEqual(listing(20))
  })

  it('keeps what an answer says nothing of', () => {
    const shown = board({ looseFiles: [clip('solo')], destinations: [{ name: 'Yverdon' }] })

    const after = withAnswer(shown, { groups: [jump('g1')] })

    expect(after.looseFiles).toEqual(shown.looseFiles)
    expect(after.destinations).toEqual(shown.destinations)
  })

  it('leaves the first scan’s page only once a scan has answered', () => {
    const scan = { added: 0, removed: 0, moved: 0, unchanged: true, fileCount: 0, groupCount: 0 }

    expect(withAnswer(NOTHING, { groups: [] }).hasManifest).toBe(false)
    expect(withAnswer(NOTHING, { groups: [], scan }).hasManifest).toBe(true)
  })
})

describe('an edit not answered yet', () => {
  it('shows at once on the file, wherever the file is', () => {
    const shown = board({ groups: [jump('g1')], looseFiles: [clip('solo')] })

    const edited = withEdits(shown, {
      fileUpdates: [clip('g1a', { cropStart: 3 }), clip('solo', { rotation: 90 })]
    })

    expect(edited.groups[0]?.files[0]?.cropStart).toBe(3)
    expect(edited.looseFiles[0]?.rotation).toBe(90)
  })

  it('changes a jump and never the files in it', () => {
    const shown = board({ groups: [jump('g1'), jump('g2')] })

    const edited = withEdits(shown, {
      groups: [jump('g1', { destination: 'Yverdon', files: [] })],
      destinations: [{ name: 'Yverdon' }]
    })

    expect(edited.groups[0]).toEqual({ ...jump('g1'), destination: 'Yverdon' })
    expect(edited.groups[1]).toEqual(jump('g2'))
    expect(edited.destinations).toEqual([{ name: 'Yverdon' }])
  })
})

describe('what the machine says while it works', () => {
  it('puts the marks on the clip they were found in', () => {
    const moments = { exit: 3, opening: 40 }
    const shown = board({ groups: [jump('g1')] })

    const after = withEvent(shown, {
      kind: 'file-done',
      work: 'moments',
      fileId: 'g1b',
      ok: true,
      moments
    })

    expect(after.groups[0]?.files.map((file) => file.moments)).toEqual([undefined, moments])
  })

  it('counts a clip whose marks could not be read as read, so the count can end', () => {
    const shown = board({ groups: [jump('g1')] })
    expect(jumpProgress(shown)).toEqual({ read: 0, total: 2 })

    const after = withEvent(shown, { kind: 'file-done', work: 'moments', fileId: 'g1a', ok: false })

    expect(jumpProgress(after)).toEqual({ read: 1, total: 2 })
  })

  it('leaves out a photo, a freed clip and a clip whose original is missing', () => {
    const shown = board({
      looseFiles: [
        clip('photo', { path: '/o/photo.JPG' }),
        clip('freed', { freed: true }),
        clip('lost'),
        clip('here', { moments: null })
      ],
      proxies: { '/o/lost.MP4': { state: 'none', play: '/o/lost.MP4', reason: ORIGINAL_MISSING } }
    })

    expect(jumpProgress(shown)).toEqual({ read: 1, total: 1 })
  })
})

describe('a link the storage no longer has', () => {
  it('is not offered for its montage, and stays on the others', () => {
    const sentTo = (folder: string) => ({
      at: 1,
      film: sent(`${folder}/film.mp4`),
      shareUrl: `https://nas.local/sharing${folder}`
    })
    const shown = board({
      groups: [
        montage('g1', 'Luc', { uploaded: sentTo('/luc') }),
        montage('g2', 'Ana', { uploaded: sentTo('/ana') })
      ],
      storage: { montages: [], lost: { folders: [], links: ['/luc'] } }
    })

    expect(withoutDeadLinks(shown).map(({ uploaded }) => uploaded?.shareUrl)).toEqual([
      undefined,
      'https://nas.local/sharing/ana'
    ])
  })
})

describe('what the board can tell from its files', () => {
  it('says when something was last sent, from the files and the montages alike', () => {
    expect(lastSent(board())).toBe(0)
    expect(
      lastSent(
        board({
          groups: [jump('g1', { files: [clip('a', { uploaded: sent('/up/a', 5) })] })],
          looseFiles: [clip('b', { uploaded: sent('/up/b', 9) })]
        })
      )
    ).toBe(9)
  })

  it('locks the files of a freed montage, and no other', () => {
    const { frozen, frozenFiles } = boardFacts(
      board({
        groups: [montage('g1', 'Luc', { freed: { at: 1, bytes: 1 } }), montage('g2', 'Ana')]
      })
    )

    expect([...frozen]).toEqual(['g1'])
    expect([...frozenFiles]).toEqual(['g1a', 'g1b'])
  })

  it('counts a passenger as delivered once every montage of theirs is done', () => {
    const done = { freed: { at: 1, bytes: 1 } }
    const facts = boardFacts(
      board({
        groups: [
          montage('g1', 'Luc', done),
          montage('g2', 'Ana', done),
          montage('g3', 'Ana'),
          montage('g4', 'Eve', { done: 1 })
        ]
      })
    )

    expect(facts.delivered).toBe(2)
    expect(facts.listed.map(({ id }) => id)).toEqual(['g3'])
  })

  it('names each passenger once, whatever the number of their montages', () => {
    const { passengers } = boardFacts(
      board({ groups: [montage('g1', 'Luc'), montage('g2', 'Luc'), montage('g3', ''), jump('g4')] })
    )

    expect(passengers).toEqual([{ firstname: 'Luc', lastname: 'Favre' }])
  })

  it('finds files, destinations and passengers by any part of their name, and says where each is', () => {
    const { find } = boardFacts(
      board({
        groups: [montage('g1', 'Luc'), jump('g2', { destination: 'Lucens' })],
        looseFiles: [clip('lucky')],
        destinations: [{ name: 'Lucens' }]
      })
    )

    expect(find('luc').map(({ label, where }) => [label, where])).toEqual([
      ['Luc Favre', 'Montage'],
      ['Lucens', 'Destination'],
      ['lucky.MP4', 'Fresh files']
    ])
    expect(find('l')).toEqual([])
  })
})
