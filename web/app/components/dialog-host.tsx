import {
  buildPassengerFolder,
  isMontage,
  isVideoFile,
  lostOf,
  passengerOf
} from '@skydock/scripts/client'
import { plural, t } from '@lingui/core/macro'
import { filesIn } from '../helpers/places'
import { folderOnStorage } from '../helpers/jumps'
import { routingEngine } from '../helpers/routing'
import { useCameras } from '../hooks/liveStore'
import type { BoardModel } from '../hooks/useBoardModel'
import { AboutDialog } from './about-dialog'
import { ForgetCameraDialog } from './camera-dialogs'
import { ConnectionDialog } from './connection-dialog'
import { DeleteJumpDialog } from './delete-jump-dialog'
import { DisconnectDialog } from './disconnect-dialog'
import { EmailDialog } from './email-dialog'
import { FilmTemplatesDialog } from './film-templates-dialog'
import { FreeDialog } from './free-dialog'
import { FreePlaceDialog } from './free-place-dialog'
import { NameMontageDialog } from './name-montage-dialog'
import { NasFolderBrowser } from './nas-folder-browser'
import { RemoveFilesDialog } from './remove-files-dialog'
import { RemovePlaceDialog } from './remove-place-dialog'
import { ResetFreshDialog } from './reset-fresh-dialog'
import { ShortcutsDialog } from './shortcuts-dialog'
import { StartAgainDialog } from './start-again-dialog'
import { TakeBackDialog } from './take-back-dialog'
import type { TakeBackMode } from './take-back-dialog'
import type { ManifestFile, ManifestGroup } from './types'
import { UploadDialog } from './upload-dialog'
import { WorkFolderDialog } from './work-folder-dialog'

type AskedUpload = { kind: 'upload'; groupId: string } | { kind: 'send'; fileIds: string[] }

type BoardDialog =
  | null
  | AskedUpload
  | { kind: 'connect' }
  | { kind: 'folder'; destination: string; back?: AskedUpload }
  | { kind: 'take-back'; mode: TakeBackMode; who: string }
  | { kind: 'start-again'; groupId: string }
  | { kind: 'free'; groupId: string }
  | { kind: 'free-place'; place: string }
  | { kind: 'remove-place'; place: string }
  | { kind: 'disconnect' }
  | { kind: 'remove-files'; fileIds: string[] }
  | { kind: 'email'; groupId: string }
  | { kind: 'reset-fresh' }
  | { kind: 'filmTemplates' }
  | { kind: 'name-montage'; groupId?: string; fileIds?: string[] }
  | { kind: 'work-folder' }
  | { kind: 'delete-jump'; groupId: string }
  | { kind: 'forget-camera'; key: string }
  | { kind: 'shortcuts' }
  | { kind: 'about' }

const isDecided = ({ cropStart, cropEnd, frame, rotation }: ManifestFile) =>
  cropStart != null || cropEnd != null || Boolean(frame) || Boolean(rotation)

const DialogHost = ({
  model,
  workFolder
}: {
  model: BoardModel
  workFolder: { folder: string; working: string | null }
}) => {
  const { known } = useCameras()
  const { board, dialog, filesNamed, folderFor, nas, setDialog } = model
  const { groups, looseFiles, destinations, montages, send, storage } = board
  if (!dialog) return null

  const close = () => setDialog(null)
  const closeThen =
    <TArgs extends unknown[]>(then: (...args: TArgs) => unknown) =>
    (...args: TArgs) => {
      close()
      void then(...args)
    }
  const group = 'groupId' in dialog ? groups.find(({ id }) => id === dialog.groupId) : undefined

  const upload = (
    about: Pick<
      Parameters<typeof UploadDialog>[0],
      'who' | 'group' | 'facts' | 'picked' | 'onUpload'
    >,
    back: AskedUpload
  ) => (
    <UploadDialog
      {...about}
      places={destinations}
      plan={model.sendPlan}
      onPlan={model.setSendPlan}
      onPickFolder={(destination) => setDialog({ kind: 'folder', destination, back })}
      onClose={close}
    />
  )

  const email = (group: ManifestGroup) => {
    const folder = folderOnStorage(group)
    const entry = storage?.montages.find((montage) => montage.folder === folder)
    const shareUrl =
      folder && lostOf(storage?.lost, folder)
        ? undefined
        : (group.uploaded?.shareUrl ?? entry?.shareUrl)
    if (!shareUrl) return null
    const videos = group.files.filter(({ path }) => isVideoFile(path)).length
    return (
      <EmailDialog
        key={group.id}
        about={{
          firstname: group.passenger?.firstname ?? '',
          lastname: group.passenger?.lastname ?? '',
          day: group.day,
          videos,
          photos: group.files.length - videos,
          seconds: montages[group.id]?.film?.seconds ?? null,
          shareUrl
        }}
        emailed={model.emailedOn(group)}
        canRecord={Boolean(folder)}
        onRecord={(sent, to) =>
          folder &&
          send({
            intent: 'mark-emailed',
            emailed: { folder, sent, ...(to.trim() ? { to: to.trim() } : {}) }
          })
        }
        onClose={close}
      />
    )
  }

  switch (dialog.kind) {
    case 'connect':
      return (
        <ConnectionDialog
          onConnect={model.connect}
          onCancel={close}
        />
      )
    case 'disconnect':
      return (
        <DisconnectDialog
          host={nas.host}
          user={nas.user}
          onClose={close}
          onConfirm={closeThen(nas.disconnect)}
        />
      )
    case 'folder': {
      const { destination, back = null } = dialog
      return (
        <NasFolderBrowser
          initialPath={folderFor(destination) ?? undefined}
          title={t`Storage folder for ${destination}`}
          onSelect={(path) => model.chooseFolder(path, destination, back)}
          onClose={() => setDialog(back)}
        />
      )
    }
    case 'upload':
      return group
        ? upload(
            {
              who: buildPassengerFolder(group.passenger, group.label),
              group: model.asOnStorage(group),
              facts: montages[group.id],
              onUpload: (plan) => model.confirmUpload(group, plan)
            },
            dialog
          )
        : null
    case 'send': {
      const files = filesNamed(dialog.fileIds)
      return upload(
        {
          who: plural(files.length, { one: '# file', other: '# files' }),
          group: {
            id: 'files',
            label: t`Files`,
            day: '',
            files,
            passenger: { firstname: t`Files`, lastname: '' }
          },
          picked: true,
          onUpload: (plan) => model.confirmSend(files, plan)
        },
        dialog
      )
    }
    case 'email':
      return group ? email(group) : null
    case 'name-montage':
      return (
        <NameMontageDialog
          jump={group}
          count={dialog.fileIds?.length}
          keeps={dialog.fileIds && model.keptHere(filesNamed(dialog.fileIds))}
          passengers={model.passengers}
          onSave={closeThen((passenger) => model.nameDropped(dialog, passenger))}
          onClose={close}
        />
      )
    case 'remove-files': {
      const files = filesNamed(dialog.fileIds)
      const from = new Set(
        files.map((file) => {
          const holder = model.groupOfFile(file)
          return holder && isMontage(holder)
            ? passengerOf(holder) || t`a montage`
            : (holder?.destination ?? file.destination ?? t`Fresh files`)
        })
      )
      const onStorage = files.filter(({ uploaded, freed }) => uploaded || freed).length
      const loose = files.every((file) => !file.destination && !model.groupOfFile(file))
      return (
        <RemoveFilesDialog
          from={from.size === 1 ? ([...from][0] ?? null) : null}
          files={files}
          onStorage={onStorage}
          canLoose={!loose && onStorage === 0}
          onClose={close}
          onChoose={closeThen((to) => model.removeTo(to, dialog.fileIds))}
        />
      )
    }
    case 'free':
      return (
        group && (
          <FreeDialog
            who={passengerOf(group)}
            group={group}
            onClose={close}
            onConfirm={() => void model.freeMontage(group)}
          />
        )
      )
    case 'free-place': {
      const { place } = dialog
      return (
        <FreePlaceDialog
          place={place}
          freeable={model.freeableOf(place)}
          onClose={close}
          onConfirm={closeThen(() => send({ intent: 'free-dropzone', destination: place }))}
        />
      )
    }
    case 'remove-place': {
      const { place } = dialog
      return (
        <RemovePlaceDialog
          place={place}
          jumps={groups.filter(({ destination }) => destination === place).length}
          loose={looseFiles.filter(({ destination }) => destination === place).length}
          linked={folderFor(place)}
          onClose={close}
          onConfirm={closeThen(() => {
            void send({ intent: 'remove-destination', destination: place })
            model.pickPlace({ kind: 'sort' })
          })}
        />
      )
    }
    case 'take-back': {
      const { mode, who } = dialog
      const theirs = model.montagesOf(who)
      const [first] = theirs
      return (
        first && (
          <TakeBackDialog
            mode={mode}
            who={who}
            groups={theirs.map(model.asOnStorage)}
            facts={theirs.map(({ id }) => montages[id])}
            onClose={close}
            onConfirm={closeThen(() => {
              void send({
                intent: mode === 'reset' ? 'reset-montage' : 'delete-montage',
                groupId: first.id
              })
              if (mode === 'delete') model.pickPlace({ kind: 'sort' })
            })}
          />
        )
      )
    }
    case 'start-again':
      return (
        group &&
        montages[group.id]?.edit && (
          <StartAgainDialog
            who={passengerOf(group)}
            onClose={close}
            onConfirm={closeThen(() => send({ intent: 'start-edit-again', groupId: group.id }))}
          />
        )
      )
    case 'delete-jump':
      return (
        group && (
          <DeleteJumpDialog
            label={group.label}
            files={group.files.length}
            copies={group.files.filter(({ processed }) => processed).length}
            onClose={close}
            onConfirm={closeThen(() => model.deleteJump(group, true))}
          />
        )
      )
    case 'reset-fresh': {
      const files = filesIn({ kind: 'sort' }, groups, looseFiles)
      return (
        <ResetFreshDialog
          files={files.length}
          decided={files.filter(isDecided).length}
          onClose={close}
          onReset={closeThen((resetWhat) => {
            model.clearSelection()
            return send({ intent: 'reset-fresh', resetWhat })
          })}
        />
      )
    }
    case 'forget-camera':
      return (
        <ForgetCameraDialog
          name={known.find(({ key }) => key === dialog.key)?.name ?? ''}
          onClose={close}
          onConfirm={closeThen(() => {
            model.pickPlace({ kind: 'sort' })
            return routingEngine
              .action({ url: '/api/camera', actionArgs: { forget: dialog.key } })
              .catch(() => undefined)
          })}
        />
      )
    case 'work-folder':
      return (
        <WorkFolderDialog
          {...workFolder}
          onClose={close}
        />
      )
    case 'filmTemplates':
      return <FilmTemplatesDialog onClose={close} />
    case 'shortcuts':
      return <ShortcutsDialog onClose={close} />
    case 'about':
      return <AboutDialog onClose={close} />
  }
}

export { DialogHost }
export type { BoardDialog }
