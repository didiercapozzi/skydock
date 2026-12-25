import { t } from '@lingui/core/macro'
import { idsOf, isMontage, passengerName } from '@skydock/scripts/client'
import type { Folder } from '../hooks/useFolder'
import { placeLabel } from '../helpers/places'
import type { Place } from '../helpers/places'
import { useBoard } from '../hooks/useBoardModel'
import type { Carried } from '../hooks/useDragAndDrop'
import type { Selection } from '../hooks/useSelection'
import { Mini } from './buttons'
import { lockReason, shownStatus } from './file-status'
import { FilePanel, FolderPanel, JumpPanel, ManyPanel, Part, SettingRow } from './inspector'
import { MontagePanel } from './montage-panel'
import { MoveTo } from './move-to'
import { LinkButtons } from './share-link'
import type { ManifestFile, ManifestGroup } from '@skydock/scripts'

const DropzonePanel = ({ name }: { name: string }) => {
  const { board, nas, placeHeld, setDialog } = useBoard()
  const { path, shareUrl } = board.destinations.find((d) => d.name === name) ?? {}
  return (
    <FolderPanel
      eyebrow={t`Destination`}
      title={name}
      sub={t`Where its files go`}>
      <Part>
        <SettingRow
          icon='storage'
          label={t`Storage folder`}
          value={path ?? t`None chosen yet`}
          mono={path !== undefined}>
          <Mini onClick={() => setDialog({ kind: 'folder', destination: name })}>
            {path ? t`Change` : t`Choose…`}
          </Mini>
        </SettingRow>
        {path && nas.connected && (
          <SettingRow
            icon='link'
            label={t`Shared link`}
            value={
              shareUrl ? (
                <a
                  href={shareUrl}
                  target='_blank'
                  rel='noreferrer'
                  className='text-accent-ink hover:underline'>
                  {shareUrl}
                </a>
              ) : (
                t`None yet`
              )
            }>
            <LinkButtons
              shareUrl={shareUrl}
              busy={board.doing !== null}
              copy={t`Copy`}
              onLink={(make) =>
                void board.send({ intent: 'destination-link', link: { folder: path, make } })
              }
            />
          </SettingRow>
        )}
      </Part>
      <div className='mt-auto px-6 pt-4 pb-6'>
        <button
          type='button'
          disabled={board.doing !== null || placeHeld(name) !== null}
          onClick={() => setDialog({ kind: 'remove-place', place: name })}
          className='cursor-pointer border-0 bg-transparent p-0 text-body font-bold text-bin disabled:opacity-40'>
          {t`Remove destination…`}
        </button>
      </div>
    </FolderPanel>
  )
}

const PlacePanel = ({
  place,
  folder,
  selection,
  jump,
  onOpenFile,
  onMakeJump
}: {
  place: Place
  folder: Folder
  selection: Selection
  jump: ManifestGroup | undefined
  onOpenFile: (file: ManifestFile) => void
  onMakeJump: (files: ManifestFile[], startsAt?: number) => Promise<void>
}) => {
  const model = useBoard()
  const { board, drag, filesNamed, statusContext, statusOf } = model
  const where = placeLabel(place)
  const picked = filesNamed(selection.pickedFiles)
  const [previewed] = selection.previewed ? filesNamed([selection.previewed]) : []
  const one = previewed ?? (picked.length === 1 ? picked[0] : undefined)
  const moveMenu = (what: Carried) => (
    <MoveTo
      here={place}
      destinations={board.destinations.map(({ name }) => name)}
      montages={model.passengers.map(passengerName)}
      onMove={(to) => drag.moveTo(to, what)}
    />
  )
  if (one) {
    const group = model.groupOfFile(one)
    const context = statusContext(one)
    const locked = lockReason(one, context)
    return (
      <FilePanel
        key={one.id}
        file={one}
        where={where}
        name={model.deliveredName(one)}
        jumpLabel={group ? model.labelOf(group) : null}
        status={shownStatus(one, context)}
        proxy={board.proxies[one.path]}
        locked={locked}
        onOpen={() => onOpenFile(one)}
        onSendBack={() => model.sendBack([one])}
        backLabel={model.backLabel([one])}
        onRetime={
          locked
            ? undefined
            : (anchorEpoch) =>
                void board.send({ intent: 'retime-file', fileIds: [one.id], anchorEpoch })
        }
        montage={model.montageOffer([one])}
        move={moveMenu({ files: [one.id] })}
      />
    )
  }
  if (picked.length > 1) {
    const fileIds = idsOf(picked)
    return (
      <ManyPanel
        files={picked}
        where={where}
        statusOf={statusOf}
        onSendBack={() => model.sendBack(picked)}
        backLabel={model.backLabel(picked)}
        onMakeJump={
          picked.every(model.inUnsorted)
            ? (startsAt) => void onMakeJump(picked, startsAt)
            : undefined
        }
        montage={model.montageOffer(picked)}
        move={moveMenu({ files: fileIds })}
        onSend={() => model.askSend(picked)}
        onRetime={(anchorEpoch) =>
          void board.send({ intent: 'gather-files-time', fileIds, anchorEpoch })
        }
        onClear={selection.clear}
      />
    )
  }
  if (jump && isMontage(jump))
    return (
      <MontagePanel
        key={jump.id}
        group={jump}
      />
    )
  if (jump) {
    const { id: groupId, destination: keeps, files } = jump
    return (
      <JumpPanel
        key={groupId}
        group={jump}
        label={model.labels.get(groupId) ?? jump.label}
        where={where}
        statusOf={statusOf}
        passengers={model.passengers}
        keeps={keeps}
        onNameMontage={(passenger) =>
          keeps ? void model.montageOf(files, passenger) : model.nameMontage(groupId, passenger)
        }
        onSelectFiles={() => selection.selectFiles(files)}
        onShift={
          board.doing !== null
            ? undefined
            : (anchorEpoch) => void board.send({ intent: 'shift-group-time', groupId, anchorEpoch })
        }
        onRename={keeps ? (name) => model.renameJump(groupId, name) : undefined}
        onDelete={() => model.deleteJump(jump)}
        move={moveMenu({ jump: groupId })}
        fileTo={
          keeps
            ? undefined
            : {
                places: board.destinations.map(({ name }) => name),
                onFile: (name) => drag.moveTo({ kind: 'dz', name }, { jump: groupId })
              }
        }
        onTrimToJump={
          files.some(({ moments }) => moments) ? () => model.trimToJump(jump) : undefined
        }
      />
    )
  }
  if (place.kind === 'dz') return <DropzonePanel name={place.name} />
  if (place.kind === 'delivered')
    return (
      <FolderPanel
        eyebrow={t`Montages`}
        title={where}
        sub={t`Done — only the storage holds them now`}
      />
    )
  return (
    <FolderPanel
      title={where}
      sub={folder.files.length > 0 ? folder.summary : undefined}
    />
  )
}

export { PlacePanel }
