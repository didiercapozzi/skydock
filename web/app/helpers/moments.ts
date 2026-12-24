import { i18n } from '@lingui/core'
import type { MessageDescriptor } from '@lingui/core'
import { msg } from '@lingui/core/macro'
import type { Moment } from '@skydock/scripts'

const NAMES: Record<Moment, MessageDescriptor> = {
  exit: msg`exit`,
  opening: msg`opening`,
  canopy: msg`canopy`,
  landing: msg`ground`
}

const momentName = (which: Moment) => i18n._(NAMES[which])

export { momentName }
