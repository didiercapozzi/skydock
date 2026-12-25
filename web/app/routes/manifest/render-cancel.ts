import { t } from '@lingui/core/macro'
import { cancelRendering } from '../../../../packages/skydock-scripts/src/filmRender'
import { refuse } from './change'
import type { Intent } from './change'

const cancelRender: Intent = ({ data }) => {
  if (!cancelRendering(data.groupId)) refuse(t`Nothing is being rendered.`)
  return { renderCancelled: true }
}

export { cancelRender }
