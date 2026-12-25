import { useLocation, useNavigate, useNavigation } from 'react-router'
import { FilmEditor } from '../components/film-editor'
import type { Route } from './+types/film-template'

const FilmTemplate = ({ params }: Route.ComponentProps) => {
  const navigate = useNavigate()
  const { state } = useNavigation()
  const { key } = useLocation()
  return (
    <FilmEditor
      key={params.name}
      template={params.name}
      onClose={() => {
        if (state !== 'idle') return
        void (key === 'default' ? navigate('/', { replace: true }) : navigate(-1))
      }}
    />
  )
}

export default FilmTemplate
