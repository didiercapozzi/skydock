import { t } from '@lingui/core/macro'
import {
  getMusicDir,
  isMusicFile,
  musicSources
} from '../../../packages/skydock-scripts/src/filmEdit'
import { takingIn } from '../helpers/film-media'

const action = takingIn(
  getMusicDir,
  {
    wanted: isMusicFile,
    refused: () => t`Only music files come in: mp3, m4a, aac, wav, ogg or flac.`
  },
  async (outputDir) => ({ music: await musicSources(outputDir) })
)

export { action }
