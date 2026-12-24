import { fileStatus, hasCompletePassenger } from '@skydock/scripts/client'
import { useParams } from 'react-router'
import { lockReason } from '../components/file-list'
import { Notice } from '../components/notice'
import { PreviewDrawer } from '../components/preview-drawer'
import { placeFromParams } from '../helpers/places'
import { useSafeSearchParams } from '../helpers/routing'
import { boardViewSchema } from '../helpers/view'
import { useBoard } from '../hooks/useBoardModel'
import { usePreview } from '../hooks/usePreview'

const searchParamsArgs = boardViewSchema

const PreviewedFile = () => {
  const { board, editFiles, statusContext } = useBoard()
  const { groups, looseFiles, note, proxies, send, setNote } = board
  const address = useParams()
  const { searchParams: view } = useSafeSearchParams(boardViewSchema)
  const place = placeFromParams(address)
  const preview = usePreview({
    groups,
    looseFiles,
    place,
    fileId: address.fileId,
    view,
    editFiles
  })
  if (!preview) return null

  const { file, jump, ...drawer } = preview
  const fileIds = [file.id]
  const context = statusContext(file)
  return (
    <PreviewDrawer
      {...drawer}
      status={fileStatus(file, context)}
      proxy={proxies[file.path]}
      locked={lockReason(file, context)}
      montage={hasCompletePassenger(jump?.passenger)}
      note={
        note && (
          <Notice
            problem={Boolean(note.problem)}
            onClose={() => setNote(null)}>
            {note.text}
          </Notice>
        )
      }
      onMomentChange={(which, seconds) =>
        void send({ intent: 'set-moment', fileIds, moment: { which, seconds } })
      }
      onMomentsReset={() => void send({ intent: 'reset-moments', fileIds })}
      onMomentsRedo={() => void send({ intent: 'redo-moments', fileIds })}
      onPlayOutside={file.freed ? undefined : () => void send({ intent: 'play-file', fileIds })}
    />
  )
}

export { searchParamsArgs }
export default PreviewedFile
