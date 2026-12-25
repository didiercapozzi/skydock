import { idsOf, isMontage, nowSeconds, passengerOf } from '@skydock/scripts'
import { refuseFrozen, theMontage } from './change'
import type { Intent } from './change'

/* A montage is done when the person says so — whatever else it has been through, and without being
   uploaded — or no longer done, taken back: all the jumps of the same montage together, since they are one
   to whoever it is for. Nothing is deleted or moved; it is only no longer something to do. */
const markDone: Intent = ({ data, manifest }) => {
  const who = passengerOf(theMontage(manifest, data.groupId))
  const jumps = manifest.groups.filter((group) => isMontage(group) && passengerOf(group) === who)
  refuseFrozen(manifest, idsOf(jumps))
  for (const jump of jumps)
    jump.done = data.done === false ? undefined : (jump.done ?? nowSeconds())
}

export { markDone }
