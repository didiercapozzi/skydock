import { getOutputDir } from '@skydock/scripts/client'
import { flushBoardChanges, getManifestPath, readRecordAsync, uploadingNow } from '@skydock/scripts'
import { diskSpace } from '../../../packages/skydock-scripts/src/diskSpace'
import { lookAtStorageSoon } from '../../../packages/skydock-scripts/src/storageLook'
import { t } from '@lingui/core/macro'
import { useEffect, useEffectEvent } from 'react'
import { Outlet, useNavigation } from 'react-router'
import type { ShouldRevalidateFunctionArgs } from 'react-router'
import { z } from 'zod'
import { BoardHeader, StatusBar } from '../components/board-header'
import type { NasLink } from '../components/board-header'
import { NewCameraDialog } from '../components/camera-dialogs'
import { DialogHost } from '../components/dialog-host'
import { FirstScan } from '../components/first-scan'
import { JobsPanel, headlineOf } from '../components/jobs-panel'
import { PendingLine, doingOf } from '../components/pending'
import { PlacesTree } from '../components/places-tree'
import { TransfersPanel } from '../components/transfers-panel'
import { hhmm } from '../components/utils'
import { jumpProgress, proxyProgress } from '../helpers/board'
import { fromComputer } from '../helpers/import'
import { typingInField } from '../helpers/keys'
import { boardAnswer, now } from '../helpers/manifest'
import { routingEngine, useSafeSearchParams } from '../helpers/routing'
import { boardViewSchema } from '../helpers/view'
import { useCameras, useDisk, useJobs } from '../hooks/liveStore'
import { useBoardModel } from '../hooks/useBoardModel'
import { useDetailsColumn } from '../hooks/useDetails'
import { usePending } from '../hooks/usePending'
import { useRoundedWindow } from '../hooks/useWindowFrame'
import type { Route } from './+types/board'

const justConnected = z.object({ connected: z.literal(true) })

const shouldRevalidate = ({ actionResult }: ShouldRevalidateFunctionArgs) =>
  justConnected.safeParse(actionResult).success

const loader = async (_args: Route.LoaderArgs) => {
  const outputDir = getOutputDir()
  const manifestPath = getManifestPath(outputDir)
  const at = now()
  await flushBoardChanges(manifestPath)
  const { manifest, unreadable } = await readRecordAsync(manifestPath).catch(() => ({
    manifest: null,
    unreadable: true
  }))
  return {
    ...(await boardAnswer(manifest ?? { version: 1, createdAt: '', files: [], groups: [] }, at)),
    disk: await diskSpace(outputDir),
    outputDir,
    storageLook: lookAtStorageSoon(outputDir),
    hasManifest: manifest !== null || unreadable,
    unreadable,
    uploading: uploadingNow()
  }
}

const Board = ({ loaderData }: Route.ComponentProps) => {
  const { searchParams: asked } = useSafeSearchParams(boardViewSchema)
  useEffect(() => {
    if (!import.meta.env.DEV || typeof PerformanceObserver === 'undefined') return
    if (!PerformanceObserver.supportedEntryTypes?.includes('long-animation-frame')) return
    const watch = new PerformanceObserver((list) => {
      for (const frame of list.getEntries())
        if (frame.duration > 50)
          console.warn(`[Board] a frame took ${Math.round(frame.duration)} ms`)
    })
    watch.observe({ type: 'long-animation-frame', buffered: false })
    return () => watch.disconnect()
  }, [])
  const model = useBoardModel(loaderData)
  const { board, nas, drag, setDialog, transfers } = model
  const { doing, isDoing, note, scan, setNote, uploading } = board
  const cornered = useRoundedWindow()
  const details = useDetailsColumn()
  const cameras = useCameras()
  const disk = useDisk() ?? loaderData.disk
  const jobs = useJobs()
  const navigating = useNavigation().state !== 'idle'
  const said = doingOf(doing)
  const pending = usePending(said !== null || navigating)
  const scanning = isDoing('scan')

  const onKey = useEffectEvent((e: KeyboardEvent) => {
    if (e.key !== '?' || model.dialog || typingInField(e)) return
    e.preventDefault()
    setDialog({ kind: 'shortcuts' })
  })
  useEffect(() => {
    const listen = (e: KeyboardEvent) => onKey(e)
    window.addEventListener('keydown', listen)
    return () => window.removeEventListener('keydown', listen)
  }, [])

  if (!board.hasManifest)
    return (
      <FirstScan
        scanning={scanning}
        onScan={() => scan({ cameras: false })}
        note={note}
        onClose={() => setNote(null)}
      />
    )

  if (asked.window === 'preview')
    return (
      <main className='ground flex h-screen flex-col overflow-hidden'>
        <Outlet context={model} />
      </main>
    )

  const askAgain = t`Ask the storage what it holds now — a file deleted there stops reading as uploaded.`
  const checkedAt = nas.checkedAt ? hhmm(nas.checkedAt) : null
  const nasLinks: NasLink[] = nas.connected
    ? [
        {
          label: nas.checking ? t`Checking the storage…` : t`Check the storage again`,
          icon: 'scan',
          title: checkedAt ? `${askAgain} ${t`Last checked ${checkedAt}.`}` : askAgain,
          disabled: nas.checking,
          onClick: () => void nas.checkRemote()
        },
        {
          label: t`Disconnect the storage`,
          icon: 'eject',
          onClick: () => setDialog({ kind: 'disconnect' })
        }
      ]
    : nas.asked
      ? [{ label: t`Connect the storage`, onClick: model.openConnect }]
      : [{ label: t`Checking the storage…`, disabled: true, onClick: () => {} }]

  const newCamera = cameras.mounted.find(({ mount }) => cameras.prompts.includes(mount))
  const stoppedByLeaving = jobs.filter(
    ({ stage, type }) => stage !== 'failed' && type !== 'proxy' && type !== 'moments'
  )

  return (
    <main
      onDragEnd={drag.endDrag}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault()
        if (!fromComputer(e)) return
        setNote(t`Drop a clip on a destination, a montage or a jump to add it.`)
      }}
      className={`ground relative flex h-screen flex-col overflow-hidden ${cornered ? 'rounded-corner' : ''}`}>
      <PendingLine active={pending} />
      <div
        data-docked={details ? '' : undefined}
        className={`group grid min-h-0 flex-1 grid-cols-1 grid-rows-[auto_auto_minmax(0,1fr)] gap-y-2.5 px-2.5 pt-2.5 pb-2 desk:px-0 desk:pt-0 desk:pb-0 desk:grid-cols-[264px_0px_minmax(0,1fr)] desk:grid-rows-[56px_minmax(0,1fr)] desk:gap-y-0 wide:transition-[grid-template-columns] wide:duration-300 wide:ease-out motion-reduce:transition-none ${
          details
            ? 'wide:grid-cols-[264px_0px_minmax(0,1fr)_0px_338px]'
            : 'wide:grid-cols-[264px_0px_minmax(0,1fr)_0px_0px]'
        }`}>
        <BoardHeader
          scanning={scanning}
          onScan={() => scan()}
          onFilmTemplates={() => setDialog({ kind: 'filmTemplates' })}
          onWorkFolder={() => setDialog({ kind: 'work-folder' })}
          onShortcuts={() => setDialog({ kind: 'shortcuts' })}
          onAbout={() => setDialog({ kind: 'about' })}
          find={model.findAnything}
        />

        <PlacesTree
          destinations={board.destinations}
          groups={model.listed}
          looseFiles={board.looseFiles}
          cameras={cameras.mounted}
          knownCameras={cameras.known}
          statusContext={model.statusContext}
          montageOpen={(group) => !model.asOnStorage(group).uploaded}
          delivered={model.delivered}
          passengerProgress={model.passengerProgress}
          onAddPlace={model.addPlace}
          dropTarget={drag.placeDrop}
          overTarget={drag.overTarget}
          flashPlace={model.flashPlace}
        />
        <Outlet context={model} />
      </div>

      <StatusBar
        doing={pending ? (said ?? t`Loading…`) : null}
        transfers={{
          open: transfers.shown > 0,
          onToggle: transfers.shown > 0 ? transfers.close : transfers.show
        }}
        proxies={proxyProgress(board)}
        jumps={jumpProgress(board)}
        disk={disk}
        nas={{ connected: nas.connected, host: nas.host, user: nas.user, links: nasLinks }}
      />

      <DialogHost
        model={model}
        workFolder={{
          folder: loaderData.outputDir,
          working:
            stoppedByLeaving.length > 0
              ? stoppedByLeaving.map((job) => headlineOf(job).what).join(' · ')
              : scanning
                ? t`A scan is running`
                : null
        }}
      />

      {newCamera && (
        <NewCameraDialog
          key={newCamera.key}
          name={newCamera.camera}
          fresh={newCamera.fresh}
          onAnswer={({ choose, ...answer }) => {
            void routingEngine
              .action({
                url: '/api/camera',
                actionArgs: { remember: { key: newCamera.key, ...answer } }
              })
              .catch(() => undefined)
            if (choose) model.pickPlace({ kind: 'camera', name: newCamera.key })
          }}
        />
      )}

      {(uploading || jobs.length > 0 || transfers.shown > 0) && (
        <div className='fixed right-4 bottom-8.5 z-40 flex flex-col items-end gap-2'>
          <JobsPanel dsmHost={nas.host} />
          {transfers.shown > 0 && (
            <TransfersPanel
              key={transfers.shown}
              dsmHost={nas.host}
              stamp={`${uploading?.key ?? ''}|${jobs.length}`}
              onClose={transfers.close}
            />
          )}
        </div>
      )}
    </main>
  )
}

export { loader, shouldRevalidate }

export default Board
