import { idsOf } from '@skydock/scripts'
import { filesOfPlace } from '../../../../packages/skydock-scripts/src/boardFiles'
import {
  hasDestination,
  removeDestination
} from '../../../../packages/skydock-scripts/src/destinations'
import { refuse, refuseBusy } from './change'
import type { Intent } from './change'

/* A place taken off the board: what was filed there is back in Fresh files, keeping its jumps and
   everything decided about them (RULES, Places). Nothing on the disk is deleted and nothing on the
   storage is touched.

   Not a place holding anything already on the storage — uploaded is the end of editing, and unfiling
   an uploaded jump would leave the board saying it belongs nowhere while the storage says otherwise.
   Not while that place, or a jump filed there, is being processed, uploaded or rendered, because what
   is being written is being written into that place's folder. */
const removeDestinationIntent: Intent = ({ data, manifest }) => {
  const name = data.destination?.trim()
  if (!name) refuse('Removing a place needs to know which one.')
  if (!hasDestination(manifest, name)) refuse('That place is no longer on the board.')
  const jumps = manifest.groups.filter((group) => group.destination === name)
  refuseBusy({ destination: name, groupIds: idsOf(jumps) })
  if ([...jumps, ...filesOfPlace(manifest, name)].some((held) => held.uploaded || held.freed))
    refuse('Something there is on the storage — uploaded is the end of editing.')
  removeDestination(manifest, name)
}

export { removeDestinationIntent }
