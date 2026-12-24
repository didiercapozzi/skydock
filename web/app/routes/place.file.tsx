import { Notice } from '../components/notice'
import { PreviewDrawer } from '../components/preview-drawer'
import { boardViewSchema } from '../helpers/view'
import { useBoard } from '../hooks/useBoardModel'
import { usePreview } from '../hooks/usePreview'

const searchParamsArgs = boardViewSchema

const PreviewedFile = () => {
  const { note, setNote } = useBoard().board
  const preview = usePreview()
  return (
    preview && (
      <PreviewDrawer
        {...preview}
        note={
          note && (
            <Notice
              problem={Boolean(note.problem)}
              onClose={() => setNote(null)}>
              {note.text}
            </Notice>
          )
        }
      />
    )
  )
}

export { searchParamsArgs }
export default PreviewedFile
