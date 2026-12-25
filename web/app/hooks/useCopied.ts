import { useState } from 'react'

const SAID_FOR_MS = 2500

const useCopied = () => {
  const [copied, setCopied] = useState<string | null>(null)
  const copy = async (what: string, copying: Promise<boolean>) => {
    if (!(await copying)) return
    setCopied(what)
    setTimeout(() => setCopied((now) => (now === what ? null : now)), SAID_FOR_MS)
  }
  return { copied, copy }
}

export { useCopied }
