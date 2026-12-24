import { regroupLooseFiles } from '@skydock/scripts'
import { refuse } from './change'
import type { Change } from './change'

/* the loose files of the sorting area are clustered into jumps again, by time */
const regroupLoose: Change = ({ manifest }) => {
  if (regroupLooseFiles(manifest) === 0)
    refuse('Nothing to regroup — the sorting area has no loose files.')
}

export { regroupLoose }
