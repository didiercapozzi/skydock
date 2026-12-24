import { t } from '@lingui/core/macro'
import type { BusyScope } from '@skydock/scripts'
import {
  boardAnswerSchema,
  busyAmong,
  montageUploadKey,
  passengerName,
  transfersFileSchema
} from '@skydock/scripts/client'
import type { Work } from '@skydock/scripts/client'
import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { refusalOf } from '../../../packages/ui/forms'
import type { StorageLook } from '../../../packages/skydock-scripts/src/storageLook'
import { NOTHING, withAnswer, withEdits, withEvent, withoutDeadLinks } from '../helpers/board'
import type { Board, Edits, Told } from '../helpers/board'
import { importFiles, whatIsComing } from '../helpers/import'
import type { Dropped } from '../helpers/import'
import { importNote, noteOf } from '../helpers/notes'
import type { Note } from '../helpers/notes'
import { routingEngine, useSafeFetcher } from '../helpers/routing'
import type { ActionData } from '../routes/manifest/args'
import { useJobs } from './liveStore'
import type { Job } from './liveStore'
import { useLiveProgress } from './useLiveProgress'

type Loaded = Told & {
  unreadable: boolean
  uploading: { key: string; label: string } | null
  storageLook?: Promise<StorageLook>
}

type Doing = Omit<ActionData, 'intent'> & { intent: ActionData['intent'] | 'scan' | 'import' }

const LOOK_EVERY_MS = 2000

const JUST_NOW_S = 120

const ASKS_THE_STORAGE = [
  'bring-back',
  'copy-back',
  'destination-link',
  'free-dropzone',
  'free-montage',
  'from-bin',
  'mark-emailed',
  'montage-link'
] satisfies ActionData['intent'][] as string[]

const UPLOAD_WAIT: ActionData = { intent: 'upload-wait' }

const isEdit = (one: Doing): one is ActionData => one.intent === 'save-groups'

const isUpload = (one: Doing): one is ActionData =>
  one.intent === 'send-files' || one.intent.startsWith('upload-')

const uploadIn = (
  { intent, destination = '', groupId = '', name = '' }: ActionData,
  board: Board
) => {
  if (intent === 'upload-group') return { key: `dest:${destination}`, label: destination }
  if (intent === 'send-files') return { key: `files:${name}`, label: name }
  const group = board.groups.find(({ id }) => id === groupId)
  return { key: montageUploadKey(groupId), label: passengerName(group?.passenger) }
}

const transferJustFailed = async () => {
  const answer = await routingEngine.loader({ url: '/api/transfers' }).catch(() => null)
  const latest = transfersFileSchema.safeParse(answer).data?.transfers[0]
  return latest?.state === 'failed' && Date.now() / 1000 - latest.at < JUST_NOW_S
}

const workOf = ({ type, groupIds = [], destinations = [] }: Job): Work[] =>
  type === 'process' || type === 'upload' || type === 'render'
    ? [{ type, groupIds, destinations }]
    : []

const useBoardState = (loaded: Loaded) => {
  const [told, setTold] = useState(() => withAnswer(NOTHING, loaded))
  const [waiting, setWaiting] = useState<Doing[]>(loaded.uploading ? [UPLOAD_WAIT] : [])
  const [note, setNoted] = useState<Note | null>(
    loaded.unreadable
      ? {
          text: t`The board’s record could not be read, so nothing is shown from it. Nothing has been changed — mend or put back manifest.json in the work folder.`,
          problem: true
        }
      : null
  )
  const quick = useSafeFetcher('/api/manifest')
  const slow = useSafeFetcher('/api/manifest')
  const uploads = useSafeFetcher('/api/manifest')
  const stops = useSafeFetcher('/api/manifest')
  const scans = useSafeFetcher('/api/scan')
  const peers = useRef<BroadcastChannel>(undefined)
  const stamp = useRef('')
  const landed = useRef({ files: 0, at: 0 })

  const board = waiting.filter(isEdit).reduce(withEdits, told)
  const doing = waiting.find((one) => !isEdit(one) && !isUpload(one)) ?? null
  const isDoing = (intent: Doing['intent'], what?: string) =>
    waiting.some(
      (one) => one.intent === intent && (!what || [one.destination, one.groupId].includes(what))
    )
  const upload = waiting.find(isUpload)
  const uploading =
    upload && (upload.intent === 'upload-wait' ? loaded.uploading : uploadIn(upload, board))

  const say = async (next: Note | null) => {
    setNoted(next)
    if (next?.problem && (await transferJustFailed()))
      setNoted((now) => (now === next ? { ...next, transfers: true } : now))
  }
  const setNote = (text: string | null) => void say(text ? { text } : null)
  const setProblem = (text: string) => void say({ text, problem: true })

  const hear = (answer: unknown) => {
    const answered = boardAnswerSchema.safeParse(answer).data
    const refused = refusalOf(answer, t`Request failed`)
    if (answered) setTold((now) => withAnswer(now, answered))
    const next = answered ? noteOf(answered) : refused && { text: refused, problem: true }
    if (next) void say(next)
    return refused ? null : (answered ?? { groups: [] })
  }

  const done = (one: Doing) => setWaiting((now) => now.filter((other) => other !== one))
  const during = async <T>(one: Doing, run: () => Promise<T>) => {
    setWaiting((now) => [...now, one])
    try {
      return await run()
    } finally {
      done(one)
    }
  }

  const laneOf = (asked: ActionData) =>
    asked.intent === 'cancel-process'
      ? stops
      : ASKS_THE_STORAGE.includes(asked.intent)
        ? slow
        : isUpload(asked)
          ? uploads
          : quick
  const change = (asked: ActionData) =>
    laneOf(asked)
      .submit(asked)
      .then((answer) => {
        const answered = hear(answer)
        peers.current?.postMessage('saved')
        return answered
      })
  const ask = (asked: ActionData) => during(asked, () => change(asked))

  const look = async (asked: ActionData) => hear(await quick.submit(asked))

  const save = (edits: Edits) => ask({ intent: 'save-groups', ...edits })

  const send = (asked: ActionData) => {
    setNote(null)
    return ask(asked)
  }

  const scan = (options: { cameras?: boolean } = {}) => {
    setNote(null)
    void during({ intent: 'scan' }, async () => hear(await scans.submit(options)))
  }

  const importDropped = async (list: Dropped[], target: string, where: string) => {
    if (list.length === 0) return
    await during({ intent: 'import' }, async () => {
      setNote(t`Looking at what was dropped…`)
      const files = await whatIsComing(list)
      if (files.length === 0) {
        setProblem(t`Nothing in that drop is a video or a photo SkyDock can show.`)
        return
      }
      setNote(null)
      const tally = await importFiles(files, target, where)
      await look({ intent: 'imported' })
      setNote(importNote(tally))
    })
  }

  const hearStorage = ({ changed, ...seen }: Partial<StorageLook>) => {
    setTold((now) => withAnswer(now, { ...now, ...seen }))
    if (changed) void look({ intent: 'look-at-board' })
  }

  const lookAsFilesLand = (files: number) => {
    const last = landed.current
    if (files === 0 || files === last.files || Date.now() - last.at < LOOK_EVERY_MS) return
    landed.current = { files, at: Date.now() }
    void look({ intent: 'imported' })
  }

  useLiveProgress((event) => {
    setTold((now) => withEvent(now, event))
    if (event.kind === 'montage' && event.rendered) {
      const who = event.who
      setNote(t`${who}’s film is rendered — ready to upload`)
    }
    if (event.kind === 'board' && event.stamp !== stamp.current) {
      stamp.current = event.stamp
      void look({ intent: 'look-at-board' })
    }
    if (event.kind !== 'job' || event.type !== 'camera-copy') return
    const { label: camera, outcome, reason, done } = event
    if (outcome)
      void look({
        intent: 'camera-copied',
        cameraCopied: { camera, ...outcome, ...(reason && { reason }) }
      })
    else lookAsFilesLand(done)
  })

  const lookAgain = useEffectEvent(() => void look({ intent: 'look-at-board' }))
  useEffect(() => {
    const channel = new BroadcastChannel('skydock-board')
    channel.onmessage = lookAgain
    peers.current = channel
    return () => channel.close()
  }, [])

  const seeStorage = useEffectEvent(hearStorage)
  const { storageLook } = loaded
  useEffect(() => {
    let current = true
    void Promise.resolve(storageLook).then((seen) => {
      if (current && seen) seeStorage(seen)
    })
    return () => {
      current = false
    }
  }, [storageLook])

  const waitForUpload = useEffectEvent(() => {
    if (loaded.uploading) void change(UPLOAD_WAIT).then(() => done(UPLOAD_WAIT))
  })
  useEffect(() => waitForUpload(), [])

  const going = useJobs().filter(({ stage }) => stage !== 'failed')
  const works = going.flatMap(workOf)
  const busyWith = (scope: BusyScope, among?: Work['type'][]) => busyAmong(works, scope, among)
  const processingOf = (scope: BusyScope) =>
    going.find((job) => job.type === 'process' && busyAmong(workOf(job), scope))?.id ?? null

  return {
    ...board,
    groups: withoutDeadLinks(board),
    doing,
    isDoing,
    uploading: uploading ?? null,
    note,
    setNote,
    setProblem,
    save,
    send,
    scan,
    importDropped,
    hearStorage,
    busyWith,
    processingOf
  }
}

export { useBoardState }
export type { Doing }
