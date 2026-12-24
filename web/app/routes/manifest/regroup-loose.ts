import { t } from '@lingui/core/macro'
import { regroupLooseFiles } from '@skydock/scripts'
import { refuse } from './change'
import type { Intent } from './change'

/* the loose files of the sorting area are clustered into jumps again, by time */
const regroupLoose: Intent = ({ manifest }) => {
  if (regroupLooseFiles(manifest) === 0)
    refuse(t`Nothing to regroup — the sorting area has no loose files.`)
}

export { regroupLoose }
