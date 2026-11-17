'use client'

import { useEffect, useState } from 'react'

export function StatusToast({ message }: { message: string }) {
  const [visible, setVisible] = useState(true)

  useEffect(() => {
    const timer = window.setTimeout(() => setVisible(false), 3500)
    return () => window.clearTimeout(timer)
  }, [])

  if (!visible) return null

  return (
    <div
      role="status"
      aria-live="polite"
      aria-atomic="true"
      className="fixed bottom-4 right-4 z-50 flex max-w-[calc(100vw-2rem)] items-center gap-3 rounded-lg border border-mantis-300 bg-mantis-50 px-4 py-3 text-sm text-mantis-950 shadow-lg"
    >
      <span>{message}</span>
      <button
        type="button"
        aria-label="Chiudi notifica"
        onClick={() => setVisible(false)}
        className="shrink-0 rounded px-1 text-xl leading-none hover:bg-mantis-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-mantis-700"
      >
        ×
      </button>
    </div>
  )
}
