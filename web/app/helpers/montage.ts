import { t } from '@lingui/core/macro'
import { isNamedMontage } from '@skydock/scripts'
import type { Manifest } from '@skydock/scripts'
import { refuse } from '../../../packages/ui/forms/server'

const montageIn = ({ groups }: Manifest, groupId: string) => {
  const group =
    groups.find((g) => g.id === groupId) ?? refuse(t`That montage is no longer on the board.`)
  if (!isNamedMontage(group)) refuse(t`Give the montage a name first.`)
  if (group.freed) refuse(t`This montage was freed from this machine.`)
  return group
}

export { montageIn }
