import { resetFresh, resetFreshTimes } from '../../../../packages/skydock-scripts/src/resetFresh'
import { refuse } from './change'
import type { Change } from './change'

const resetFreshIntent: Change = async ({ data, manifest }) => {
  const what = data.resetWhat ?? 'everything'
  const reset = await (what === 'times' ? resetFreshTimes : resetFresh)(manifest)
  if (!reset) refuse('There is nothing in Fresh files to reset.')
  return { reset: { ...reset, what } }
}

export { resetFreshIntent }
