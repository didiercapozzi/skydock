import { getManifestPath, getOutputDir, openBoard } from '@skydock/scripts'
import { useLocation, useNavigate, useNavigation } from 'react-router'
import { FilmEditor } from '../components/film-editor'
import { placeHref, placeOfGroup } from '../helpers/places'
import type { Route } from './+types/edit'

const loader = async ({ params }: Route.LoaderArgs) => {
  const manifest = await openBoard(getManifestPath(getOutputDir())).catch(() => null)
  const group = manifest?.groups.find((g) => g.id === params.groupId)
  return {
    groupId: params.groupId,
    day: group?.day,
    back: placeHref(group ? placeOfGroup(group) : { kind: 'montages' })
  }
}

const Edit = ({ loaderData }: Route.ComponentProps) => {
  const navigate = useNavigate()
  const { state } = useNavigation()
  const { key } = useLocation()
  const { groupId, day, back } = loaderData
  return (
    <FilmEditor
      key={groupId}
      groupId={groupId}
      day={day}
      onClose={() => {
        if (state !== 'idle') return
        void (key === 'default' ? navigate(back, { replace: true }) : navigate(-1))
      }}
    />
  )
}

export { loader }
export default Edit
