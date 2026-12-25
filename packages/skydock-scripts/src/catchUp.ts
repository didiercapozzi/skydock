import { messageOf } from './lib/words'
import { buildMissingMoments } from './momentPass'
import { repairCutProxies } from './montageClips'
import { buildMissingProxies } from './proxy'

const said = (what: string) => (e: unknown) => {
  console.error(`${what} failed:`, messageOf(e))
}

const catchUp = async (outputDir?: string) => {
  await Promise.all([
    buildMissingProxies(outputDir)
      .catch(said('[Proxy] making the small copies'))
      .then(() => repairCutProxies(outputDir))
      .catch(said('[Process] cutting the small copies')),
    buildMissingMoments(outputDir).catch(said('[Moments] finding the jumps'))
  ])
}

export { catchUp }
