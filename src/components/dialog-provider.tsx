'use client'

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react'

type ConfirmOptions = {
  title: string
  message: string
  confirmLabel?: string
  cancelLabel?: string
}

type DialogContextValue = {
  confirm(options: ConfirmOptions): Promise<boolean>
  showValidation(options: {
    title: string
    message: string
    returnFocus: HTMLElement
  }): void
}

type ActiveDialog =
  | {
      kind: 'confirm'
      title: string
      message: string
      confirmLabel: string
      cancelLabel: string
      resolve: (confirmed: boolean) => void
    }
  | {
      kind: 'validation'
      title: string
      message: string
    }

const DialogContext = createContext<DialogContextValue | null>(null)

export function useDialog() {
  const context = useContext(DialogContext)
  if (!context) throw new Error('useDialog deve essere usato dentro DialogProvider.')
  return context
}

export function DialogProvider({ children }: { children: ReactNode }) {
  const [dialog, setDialog] = useState<ActiveDialog | null>(null)
  const dialogRef = useRef<ActiveDialog | null>(null)
  const returnFocusRef = useRef<HTMLElement | null>(null)
  const cancelButtonRef = useRef<HTMLButtonElement>(null)
  const closeButtonRef = useRef<HTMLButtonElement>(null)
  const containerRef = useRef<HTMLElement>(null)
  const id = useId()
  const titleId = `${id}-title`
  const messageId = `${id}-message`

  useEffect(() => {
    if (!dialog) return
    if (dialog.kind === 'confirm') cancelButtonRef.current?.focus()
    else closeButtonRef.current?.focus()
  }, [dialog])

  const confirm = useCallback((options: ConfirmOptions) => {
    return new Promise<boolean>((resolve) => {
      returnFocusRef.current =
        document.activeElement instanceof HTMLElement ? document.activeElement : null
      const next: ActiveDialog = {
        kind: 'confirm',
        title: options.title,
        message: options.message,
        confirmLabel: options.confirmLabel ?? 'Conferma',
        cancelLabel: options.cancelLabel ?? 'Annulla',
        resolve,
      }
      dialogRef.current = next
      setDialog(next)
    })
  }, [])

  const showValidation = useCallback(
    (options: { title: string; message: string; returnFocus: HTMLElement }) => {
      if (dialogRef.current) return
      returnFocusRef.current = options.returnFocus
      const next: ActiveDialog = {
        kind: 'validation',
        title: options.title,
        message: options.message,
      }
      dialogRef.current = next
      setDialog(next)
    },
    [],
  )

  useEffect(() => {
    const handleInvalid = (event: Event) => {
      const control = event.target
      if (
        !(control instanceof HTMLInputElement) &&
        !(control instanceof HTMLSelectElement) &&
        !(control instanceof HTMLTextAreaElement)
      ) {
        return
      }

      event.preventDefault()
      const label =
        control.labels?.[0] ??
        control.closest('div')?.querySelector('label')
      const fieldName =
        label?.textContent?.trim() ||
        control.getAttribute('aria-label') ||
        control.name ||
        'Campo'
      const message = control.validity.valueMissing
        ? `${fieldName} è obbligatorio.`
        : control.validity.patternMismatch
          ? `${fieldName}: ${control.title || 'il formato non è valido.'}`
          : `${fieldName}: ${control.title || 'il valore non è valido.'}`

      showValidation({
        title: 'Controlla i dati inseriti',
        message,
        returnFocus: control,
      })
    }

    document.addEventListener('invalid', handleInvalid, true)
    return () => document.removeEventListener('invalid', handleInvalid, true)
  }, [showValidation])

  const finish = useCallback((confirmed: boolean) => {
    const current = dialogRef.current
    if (!current) return
    dialogRef.current = null
    setDialog(null)
    if (current.kind === 'confirm') current.resolve(confirmed)
    const returnFocus = returnFocusRef.current
    returnFocusRef.current = null
    window.requestAnimationFrame(() => {
      if (returnFocus?.isConnected) returnFocus.focus()
    })
  }, [])

  function handleKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (event.key === 'Escape') {
      event.preventDefault()
      finish(false)
      return
    }
    if (event.key !== 'Tab') return

    const focusable = Array.from(
      containerRef.current?.querySelectorAll<HTMLElement>(
        'button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href], [tabindex]:not([tabindex="-1"])',
      ) ?? [],
    )
    const first = focusable[0]
    const last = focusable[focusable.length - 1]
    if (!first || !last) {
      event.preventDefault()
      containerRef.current?.focus()
    } else if (event.shiftKey && document.activeElement === first) {
      event.preventDefault()
      last.focus()
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault()
      first.focus()
    }
  }

  const value = { confirm, showValidation }

  return (
    <DialogContext.Provider value={value}>
      {children}
      {dialog && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/50 p-4">
          <section
            ref={containerRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            aria-describedby={messageId}
            tabIndex={-1}
            onKeyDown={handleKeyDown}
            className="w-full max-w-lg space-y-5 rounded-lg bg-white p-6 shadow-xl"
          >
            <div className="space-y-2">
              <h2 id={titleId} className="text-xl font-semibold text-slate-900">
                {dialog.title}
              </h2>
              <p id={messageId} className="text-sm text-slate-700">
                {dialog.message}
              </p>
            </div>
            {dialog.kind === 'confirm' ? (
              <div className="flex justify-end gap-3">
                <button
                  ref={cancelButtonRef}
                  type="button"
                  onClick={() => finish(false)}
                  className="rounded border border-gray-300 px-4 py-2 text-sm hover:bg-gray-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-mantis-700"
                >
                  {dialog.cancelLabel}
                </button>
                <button
                  type="button"
                  onClick={() => finish(true)}
                  className="rounded bg-mantis-700 px-4 py-2 text-sm text-white hover:bg-mantis-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-mantis-700"
                >
                  {dialog.confirmLabel}
                </button>
              </div>
            ) : (
              <div className="flex justify-end">
                <button
                  ref={closeButtonRef}
                  type="button"
                  onClick={() => finish(false)}
                  className="rounded bg-mantis-700 px-4 py-2 text-sm text-white hover:bg-mantis-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-mantis-700"
                >
                  Chiudi
                </button>
              </div>
            )}
          </section>
        </div>
      )}
    </DialogContext.Provider>
  )
}
