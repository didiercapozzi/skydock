const GROUP_GAP_SECONDS = 900

const VIDEO_EXTENSIONS = ['mp4', 'mov', 'avi', 'mkv', 'mts', 'm4v', '3gp']

const PHOTO_EXTENSIONS = [
  'jpg',
  'jpeg',
  'png',
  'dng',
  'raw',
  'tif',
  'tiff',
  'heic',
  'heif',
  'arw',
  'cr2',
  'cr3',
  'nef',
  'orf',
  'rw2',
  'raf'
]

const STITCHED_EXTENSION = '360'

const VIDEO_EXTENSIONS_SET = new Set(VIDEO_EXTENSIONS.map((e) => e.toLowerCase()))

const PHOTO_EXTENSIONS_SET = new Set(PHOTO_EXTENSIONS.map((e) => e.toLowerCase()))

const MEDIA_EXTENSIONS_SET = new Set(
  [...VIDEO_EXTENSIONS, ...PHOTO_EXTENSIONS].map((e) => e.toLowerCase())
)

const getExtension = (filePath: string) => {
  const base = filePath.split(/[\\/]/).pop() ?? filePath
  const dot = base.lastIndexOf('.')
  return dot < 1 ? '' : base.slice(dot + 1).toLowerCase()
}

const isMediaName = (name: string) =>
  !name.startsWith('._') && MEDIA_EXTENSIONS_SET.has(getExtension(name))

const isDroppable = (name: string) =>
  isMediaName(name) || (!name.startsWith('._') && getExtension(name) === STITCHED_EXTENSION)

const GRAVITY = 9.81

export {
  getExtension,
  GRAVITY,
  GROUP_GAP_SECONDS,
  isDroppable,
  isMediaName,
  MEDIA_EXTENSIONS_SET,
  STITCHED_EXTENSION,
  PHOTO_EXTENSIONS_SET,
  VIDEO_EXTENSIONS_SET
}
