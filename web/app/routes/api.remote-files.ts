import { getOutputDir } from '@skydock/scripts'
import { checkStorage } from '../../../packages/skydock-scripts/src/storageLook'

const loader = async () => Response.json(await checkStorage(getOutputDir()))

export { loader }
