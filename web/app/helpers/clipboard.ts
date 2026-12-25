const tried = async (copying: () => Promise<void>) => {
  try {
    await copying()
    return true
  } catch {
    return false
  }
}

const copyText = (text: string) => tried(() => navigator.clipboard.writeText(text))

const copyLaidOut = async (html: string, text: string) =>
  (await tried(() =>
    navigator.clipboard.write([
      new ClipboardItem({
        'text/html': new Blob([html], { type: 'text/html' }),
        'text/plain': new Blob([text], { type: 'text/plain' })
      })
    ])
  )) || copyText(text)

export { copyLaidOut, copyText }
