'use client'

import { useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { useDialog } from '@/components/dialog-provider'
import { saveRatingTokenAction } from '@/lib/publish-rating'

type RatingTokenDialogProps = {
  formId: string
  tokenConfigured: boolean
  serverManaged: boolean
  initialError?: string
  label: string
  confirmationMessage: string
}

export function RatingTokenDialog({
  formId,
  tokenConfigured,
  serverManaged,
  initialError,
  label,
  confirmationMessage,
}: RatingTokenDialogProps) {
  const { confirm } = useDialog()
  const [open, setOpen] = useState(Boolean(initialError))
  const [token, setToken] = useState('')
  const [error, setError] = useState(initialError ?? '')
  const [saving, setSaving] = useState(false)
  const tokenInputRef = useRef<HTMLInputElement>(null)
  const id = useId()

  useEffect(() => {
    if (open && !serverManaged) tokenInputRef.current?.focus()
  }, [open, serverManaged])

  function submitPublication() {
    const form = document.getElementById(formId)
    if (!(form instanceof HTMLFormElement)) {
      throw new Error('Modulo di pubblicazione non disponibile.')
    }
    form.requestSubmit()
  }

  async function handlePublish() {
    if (!tokenConfigured) {
      setOpen(true)
      return
    }
    const confirmed = await confirm({
      title: 'Conferma operazione',
      message: confirmationMessage,
    })
    if (confirmed) submitPublication()
  }

  async function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    setSaving(true)
    try {
      const result = await saveRatingTokenAction(token)
      if (!result.ok) {
        setError(result.message)
        return
      }
      setOpen(false)
      setToken('')
      submitPublication()
    } finally {
      setSaving(false)
    }
  }

  function handleKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (event.key === 'Escape') {
      event.preventDefault()
      setOpen(false)
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => void handlePublish()}
        className="rounded border border-mantis-700 bg-mantis-700 px-3 py-1.5 text-left text-sm font-medium text-white hover:bg-mantis-800"
      >
        {label}
      </button>
      {open && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/50 p-4">
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby={`${id}-title`}
            aria-describedby={`${id}-description`}
            tabIndex={-1}
            onKeyDown={handleKeyDown}
            className="w-full max-w-lg space-y-5 rounded-lg bg-white p-6 shadow-xl"
          >
            <div className="space-y-2">
              <h2 id={`${id}-title`} className="text-xl font-semibold text-slate-900">
                Configura token classifica
              </h2>
              <p id={`${id}-description`} className="text-sm text-slate-700">
                {serverManaged
                  ? 'Il token deve essere configurato dall’amministratore del server.'
                  : 'Richiedi il token Bearer all’amministratore della classifica. Il token verrà salvato nel profilo locale e usato per inviare i risultati.'}
              </p>
            </div>
            {serverManaged ? (
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="rounded bg-mantis-700 px-4 py-2 text-sm text-white hover:bg-mantis-800"
                >
                  Annulla
                </button>
              </div>
            ) : (
              <form onSubmit={handleSave} className="space-y-4">
                <label htmlFor={`${id}-token`} className="block text-sm font-medium text-slate-800">
                  Token Bearer
                </label>
                <input
                  ref={tokenInputRef}
                  id={`${id}-token`}
                  type="password"
                  autoComplete="new-password"
                  maxLength={512}
                  required
                  value={token}
                  onChange={(event) => setToken(event.target.value)}
                  className="w-full rounded border border-slate-300 px-3 py-2 text-sm"
                />
                {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
                <div className="flex justify-end gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setOpen(false)
                      setToken('')
                      setError('')
                    }}
                    className="rounded border border-gray-300 px-4 py-2 text-sm hover:bg-gray-100"
                  >
                    Annulla
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="rounded bg-mantis-700 px-4 py-2 text-sm text-white enabled:hover:bg-mantis-800 disabled:opacity-50"
                  >
                    {saving ? 'Salvataggio…' : 'Salva e invia'}
                  </button>
                </div>
              </form>
            )}
          </section>
        </div>
      )}
    </>
  )
}
