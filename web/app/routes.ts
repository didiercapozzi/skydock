import { type RouteConfig, index, layout, route } from '@react-router/dev/routes'

const routes = [
  layout('routes/board.tsx', [
    index('routes/place.home.tsx'),
    route(':kind/:name?', 'routes/place.tsx', [route('file/:fileId', 'routes/place.file.tsx')])
  ]),
  route('edit/:groupId', 'routes/edit.tsx'),
  route('film-template/:name', 'routes/film-template.tsx'),
  route('api/manifest', 'routes/api.manifest.ts'),
  route('api/nas', 'routes/api.nas.ts'),
  route('api/scan', 'routes/api.scan.ts'),
  route('api/camera', 'routes/api.camera.ts'),
  route('api/camera-file', 'routes/api.camera-file.ts'),
  route('api/bin', 'routes/api.bin.ts'),
  route('api/busy', 'routes/api.busy.ts'),
  route('api/import', 'routes/api.import.ts'),
  route('api/dropped', 'routes/api.dropped.ts'),
  route('api/edit', 'routes/api.edit.ts'),
  route('api/follow', 'routes/api.follow.ts'),
  route('api/edit-clips', 'routes/api.edit-clips.ts'),
  route('api/film-templates', 'routes/api.film-templates.ts'),
  route('api/film-template-export', 'routes/api.film-template-export.ts'),
  route('api/film-template-import', 'routes/api.film-template-import.ts'),
  route('api/music', 'routes/api.music.ts'),
  route('api/images', 'routes/api.images.ts'),
  route('api/transfers', 'routes/api.transfers.ts'),
  route('api/events', 'routes/api.events.ts'),
  route('api/remote-files', 'routes/api.remote-files.ts'),
  route('api/storage-look', 'routes/api.storage-look.ts'),
  route('api/storage-folder', 'routes/api.storage-folder.ts'),
  route('api/share-link', 'routes/api.share-link.ts'),
  route('api/storage-file/*', 'routes/api.storage-file.$.ts'),
  route('api/file/*', 'routes/api.file.$.tsx'),
  route('api/thumb/*', 'routes/api.thumb.$.tsx'),
  route('api/track/*', 'routes/api.track.$.ts')
] satisfies RouteConfig

export default routes
