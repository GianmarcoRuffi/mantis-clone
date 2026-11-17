'use client'

import { useEffect, useState } from 'react'

export function StatusToast({ message, tone = 'success' }: {
  message: string
  tone?: 'success' | 'warning'
}) {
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
      className={`fixed bottom-4 right-4 z-50 flex max-w-[calc(100vw-2rem)] items-center gap-3 rounded-lg border px-4 py-3 text-sm shadow-lg ${tone === 'warning' ? 'border-amber-300 bg-amber-50 text-amber-950' : 'border-mantis-300 bg-mantis-50 text-mantis-950'}`}
    >
      <span>{message}</span>
      <button
        type="button"
        aria-label="Chiudi notifica"
        onClick={() => setVisible(false)}
        className="shrink-0 rounded px-1 text-xl leading-none hover:bg-black/5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-current"
      >
        ×
      </button>
    </div>
  )
}
