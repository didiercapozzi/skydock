import { useState } from 'react'

const carry = (e: React.DragEvent, what: string) => {
  e.dataTransfer.setData('text/plain', what)
  e.dataTransfer.effectAllowed = 'copy'
}

const useDropZone = (onDrop: (what: string) => void) => {
  const [over, setOver] = useState(false)
  return {
    over,
    zone: {
      onDragOver: (e: React.DragEvent) => {
        e.preventDefault()
        setOver(true)
      },
      onDragLeave: () => setOver(false),
      onDrop: (e: React.DragEvent) => {
        e.preventDefault()
        setOver(false)
        const what = e.dataTransfer.getData('text/plain')
        if (what) onDrop(what)
      }
    }
  }
}

export { carry, useDropZone }
