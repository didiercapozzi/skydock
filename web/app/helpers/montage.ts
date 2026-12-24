import { isNamedMontage } from '@skydock/scripts'
import type { Manifest } from '@skydock/scripts'
import { refuse } from '../../../packages/ui/forms/server'

const montageIn = ({ groups }: Manifest, groupId: string) => {
  const group =
    groups.find((g) => g.id === groupId) ?? refuse('This montage is not on the board any more.')
  if (!isNamedMontage(group)) refuse('Give the montage a name first.')
  if (group.freed) refuse('This montage was freed from this machine.')
  return group
}

export { montageIn }
