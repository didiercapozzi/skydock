import { idsOf, isMontage, nowSeconds, passengerOf } from '@skydock/scripts'
import { refuse, refuseFrozen } from './change'
import type { Change } from './change'

/* A montage is done when the person says so — whatever else it has been through, and without being
   uploaded — or no longer done, taken back: all the jumps of the same montage together, since they are one
   to whoever it is for. Nothing is deleted or moved; it is only no longer something to do. */
const markDone: Change = ({ data, manifest }) => {
  const montages = manifest.groups.filter(isMontage)
  const group =
    montages.find((g) => g.id === data.groupId) ?? refuse('That montage is no longer on the board.')
  const jumps = montages.filter((g) => passengerOf(g) === passengerOf(group))
  refuseFrozen(manifest, idsOf(jumps))
  for (const jump of jumps)
    jump.done = data.done === false ? undefined : (jump.done ?? nowSeconds())
}

export { markDone }
