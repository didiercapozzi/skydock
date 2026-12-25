import type { ProxyFact } from './boardAnswer'
import type { ManifestFile } from './types'

const ORIGINAL_MISSING = 'The original is not on this machine'

const isWaited = (fact?: ProxyFact) => fact?.state === 'none' && !fact.reason

const waitingForProxy = (files: ManifestFile[], facts: Record<string, ProxyFact>) =>
  files.filter(({ path }) => isWaited(facts[path]))

export { isWaited, ORIGINAL_MISSING, waitingForProxy }
