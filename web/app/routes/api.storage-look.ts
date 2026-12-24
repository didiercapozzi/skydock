import { getOutputDir } from '@skydock/scripts'
import { lookAtStorage } from '../../../packages/skydock-scripts/src/storageLook'

const loader = async () => Response.json(await lookAtStorage(getOutputDir()))

export { loader }
