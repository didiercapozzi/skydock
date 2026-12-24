import {
  getImagesDir,
  imageSources,
  isImageFile
} from '../../../packages/skydock-scripts/src/filmEdit'
import { takingIn } from '../helpers/film-media'

const action = takingIn(
  getImagesDir,
  { wanted: isImageFile, refused: 'Only pictures come in: png, jpg, jpeg or webp.' },
  async (outputDir) => ({ images: await imageSources(outputDir) })
)

export { action }
