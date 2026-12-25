import { onCamera, serveFile } from '../helpers/serve-file'

const loader = async ({ request }: { request: Request }) => {
  const found = await onCamera(new URL(request.url).searchParams.get('path') ?? '')
  if (!found) return new Response('Not found', { status: 404 })
  return serveFile(found.filePath, request, found.stat.size)
}

export { loader }
