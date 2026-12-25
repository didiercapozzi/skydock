import { catchUp } from '../packages/skydock-scripts/src/catchUp'
import { scanMedia } from '../packages/skydock-scripts/src/scan'

await scanMedia()
await catchUp()
