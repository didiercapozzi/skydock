import { t } from '@lingui/core/macro'
import { idsOf, lastSegment } from '@skydock/scripts/client'
import { useEffect, useState } from 'react'
import { Outlet, useNavigate, useParams } from 'react-router'
import type { StorageFile } from '../../../packages/skydock-scripts/src/storageEntry'
import { BinFiles } from '../components/bin-files'
import { Seg } from '../components/buttons'
import { CameraBody } from '../components/camera-page'
import { ComparisonDialog } from '../components/comparison-dialog'
import type { Sides } from '../components/comparison-dialog'
import { DeliveredList } from '../components/delivered-list'
import { FileBrowser } from '../components/file-browser'
import { lockReason } from '../components/file-status'
import { Shell } from '../components/inspector'
import { MontageBody, MontageStorage } from '../components/montage-view'
import { Notice } from '../components/notice'
import { MontagesOwed, PlaceHead } from '../components/place-head'
import { PlacePane } from '../components/place-pane'
import { PlacePanel } from '../components/place-panel'
import { FolderCard } from '../components/storage-folder'
import type { ManifestFile } from '@skydock/scripts'
import { filesOf, lastSent } from '../helpers/board'
import { placeFromParams, placeKey, placeLabel } from '../helpers/places'
import type { Place as At } from '../helpers/places'
import { openFile } from '../helpers/previewWindow'
import { useSafeSearchParams } from '../helpers/routing'
import { boardViewSchema } from '../helpers/view'
import { StorageTwinsContext } from '../hooks/storageTwins'
import { useBoard } from '../hooks/useBoardModel'
import { setDetailsColumn } from '../hooks/useDetails'
import { useFolder } from '../hooks/useFolder'
import { useSelection } from '../hooks/useSelection'
import { useStorageFolder } from '../hooks/useStorageFolder'

const searchParamsArgs = boardViewSchema

const PlacePage = ({ place }: { place: At }) => {
  const model = useBoard()
  const { board, nas } = model
  const { note, send, setNote, setProblem } = board
  const goTo = useNavigate()
  const { fileId } = useParams()
  const folder = useFolder(place)
  const { groups, jump, look, looking, order, query } = folder
  const [asked, setAsked] = useState<Sides | null>(null)
  const isHere = (jumpId: string) => groups.some(({ id }) => id === jumpId)
  const comparing = asked && isHere(asked.left) && isHere(asked.right) ? asked : null
  const [lookIn, setLookIn] = useState<'local' | 'storage'>()

  const dropzone = place.kind === 'dz' ? place.name : undefined
  const theirs = place.kind === 'pax' ? groups : []
  const [host] = theirs
  const sole = theirs.length === 1 ? board.groups.find(({ id }) => id === host?.id) : undefined
  const delivered = nas.connected && sole?.uploaded ? sole : undefined
  const tabbed =
    nas.connected &&
    !delivered &&
    (dropzone !== undefined || theirs.some(({ uploaded }) => uploaded))
  const onlyThere = theirs.length > 0 && theirs.every(({ freed }) => freed)
  const view = tabbed ? (lookIn ?? (onlyThere ? 'storage' : 'local')) : 'local'

  const open = (file: ManifestFile) => {
    if (!file.freed) openFile(goTo, place, file.id, looking)
  }
  const selection = useSelection({
    cleared: model.picksGone,
    order: delivered || view === 'storage' ? [] : order,
    paused: fileId !== undefined || model.dialog !== null || comparing !== null,
    pickable: (id) =>
      model.filesNamed([id]).some((file) => !lockReason(file, model.statusContext(file))),
    onOpen: open,
    onDelete: (ids) => model.sendBack(model.filesNamed(ids))
  })
  const describes =
    place.kind === 'pax' ||
    fileId !== undefined ||
    selection.pickedFiles.length > 0 ||
    (jump !== undefined && looking.card !== undefined)
  useEffect(() => {
    if (describes) setDetailsColumn(true)
  }, [describes])

  const makeJump = async (files: ManifestFile[], startsAt?: number) => {
    const answer = await model.moveFiles(idsOf(files), {
      destination: null,
      newGroup: true,
      startsAt
    })
    const made = answer?.groups.find((group) => group.files.some(({ id }) => id === files[0]?.id))
    if (made) look({ card: `jump:${made.id}` })
  }

  const storage = useStorageFolder(
    dropzone && nas.connected ? { destination: dropzone } : null,
    lastSent(board),
    setProblem
  )
  const upThere = storage.folder?.ok ? storage.folder.files : []
  const hereToo = new Set(
    folder.files.flatMap(({ id, processed }) =>
      processed && board.outputs[id]?.exists ? [lastSegment(processed.path)] : []
    )
  )
  const bringBack = ({ name, path }: StorageFile) => {
    const mine = filesOf(board).find(({ uploaded }) => uploaded?.remotePath === path)
    if (mine) void send({ intent: 'bring-back', fileIds: [mine.id] })
    else setProblem(t`${name} was not sent from this machine, so it cannot come back.`)
  }

  const takes =
    place.kind === 'sort'
      ? 'sort'
      : dropzone
        ? `dest:${dropzone}`
        : host && !host.freed
          ? `group:${host.id}`
          : null

  return (
    <StorageTwinsContext
      value={
        dropzone
          ? {
              byName: new Map(upThere.map((file) => [file.name, file])),
              dsmHost: nas.host ?? null
            }
          : null
      }>
      <PlacePane
        label={placeLabel(place)}
        head={
          <PlaceHead
            place={place}
            folder={folder}
            montage={sole}
          />
        }
        note={
          <>
            {(place.kind === 'montages' || place.kind === 'unnamed') && (
              <MontagesOwed
                place={place}
                groups={groups}
              />
            )}
            {note && !fileId && (
              <Notice
                problem={Boolean(note.problem)}
                onClose={() => setNote(null)}
                onOpen={note.transfers ? model.transfers.show : undefined}>
                {note.text}
              </Notice>
            )}
          </>
        }
        onImport={
          takes === null
            ? undefined
            : (list) => void board.importDropped(list, takes, placeLabel(place))
        }>
        {tabbed && (
          <div className='py-1'>
            <Seg
              label={t`Where to look`}
              value={view}
              options={[
                ['local', t`Local`],
                ['storage', t`On the storage`]
              ]}
              onPick={setLookIn}
            />
          </div>
        )}
        {delivered ? (
          <MontageBody group={delivered} />
        ) : view === 'storage' && dropzone ? (
          <FolderCard
            listing={storage.folder}
            dsmHost={nas.host}
            hereToo={hereToo}
            onAgain={storage.again}
            onLink={storage.link}
            onBringBack={bringBack}
          />
        ) : view === 'storage' ? (
          <div className='mb-2 flex flex-col gap-3'>
            {theirs.map((group) => (
              <MontageStorage
                key={group.id}
                group={group}
              />
            ))}
          </div>
        ) : place.kind === 'camera' ? (
          <CameraBody camera={place.name} />
        ) : place.kind === 'delivered' ? (
          <DeliveredList
            groups={board.groups.filter(model.finished)}
            query={query}
          />
        ) : place.kind === 'bin' ? (
          <BinFiles
            query={query}
            stamp={filesOf(board).length}
            bringing={board.isDoing('from-bin')}
            onBringBack={(paths) => void send({ intent: 'from-bin', paths })}
          />
        ) : (
          <FileBrowser
            folder={folder}
            selection={selection}
            alone={sole !== undefined}
            tabbed={tabbed}
            empty={
              query.trim()
                ? t`Nothing here matches that.`
                : place.kind === 'sort'
                  ? t`Nothing left to sort. Copy more cameras off and rescan to see their jumps here.`
                  : t`Nothing here yet. Drag a jump onto this folder, or drop files from the computer.`
            }
            onOpenFile={open}
            onCompare={(left, right) => setAsked({ left, right })}
          />
        )}
      </PlacePane>

      <Shell>
        <PlacePanel
          place={place}
          folder={folder}
          selection={selection}
          jump={jump}
          onOpenFile={open}
          onMakeJump={makeJump}
        />
      </Shell>

      {comparing && (
        <ComparisonDialog
          jumps={groups}
          shown={comparing}
          labels={model.labels}
          proxies={model.board.proxies}
          statusOf={model.statusOf}
          onShow={setAsked}
          onClose={() => setAsked(null)}
          onMerge={(leftId, rightId, anchorEpoch) => {
            setAsked(null)
            selection.clear()
            void send({ intent: 'merge-groups', leftId, rightId, anchorEpoch })
          }}
        />
      )}

      <Outlet context={model} />
    </StorageTwinsContext>
  )
}

const Place = () => {
  const model = useBoard()
  const place = placeFromParams(useParams())
  const { searchParams: looking } = useSafeSearchParams(boardViewSchema)
  return looking.window === 'preview' ? (
    <Outlet context={model} />
  ) : (
    <PlacePage
      key={placeKey(place)}
      place={place}
    />
  )
}

export { searchParamsArgs }
export default Place
