import { inWorkFolder, serveFile } from '../helpers/serve-file'

const loader = async ({
  params,
  request
}: {
  params: Record<string, string | undefined>
  request: Request
}) => {
  const found = await inWorkFolder(params['*'])
  if (!found) return new Response('Not found', { status: 404 })
  return serveFile(found.filePath, request, found.stat.size)
}

export { loader }
