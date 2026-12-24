import { getOutputDir, messageOf, saveUploadedFiles } from '@skydock/scripts'

const takingIn =
  (
    dirOf: (outputDir: string) => string,
    { wanted, refused }: { wanted: (name: string) => boolean; refused: () => string },
    listed: (outputDir: string) => Promise<object>
  ) =>
  async ({ request }: { request: Request }) => {
    const outputDir = getOutputDir()
    try {
      const files = (await request.formData())
        .getAll('files')
        .filter((entry) => entry instanceof File)
        .filter(({ name }) => wanted(name))
      if (files.length === 0) return Response.json({ ok: false, error: refused() }, { status: 400 })
      await saveUploadedFiles(dirOf(outputDir), files)
      return Response.json({ ok: true, ...(await listed(outputDir)) })
    } catch (e) {
      return Response.json({ ok: false, error: messageOf(e) }, { status: 422 })
    }
  }

export { takingIn }
