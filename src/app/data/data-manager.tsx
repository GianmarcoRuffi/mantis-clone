'use client'

import { useRef, useState } from 'react'
import { useDialog } from '@/components/dialog-provider'
import type { CatalogCounts } from '@/lib/catalog'
import { CATALOG_FILE_MAX_BYTES } from '@/lib/catalog-format'
import { saveRatingTokenAction } from '@/lib/publish-rating'
import { importUploadedCatalog, previewUploadedCatalog } from './actions'

function formDataFor(file: File) {
  const formData = new FormData()
  formData.set('catalog', file)
  return formData
}

function countText(count: number, singular: string, plural: string) {
  return `${count} ${count === 1 ? singular : plural}`
}

export function DataManager({
  isSqlite,
  tokenConfigured,
  serverManaged,
}: {
  isSqlite: boolean
  tokenConfigured: boolean
  serverManaged: boolean
}) {
  const [file, setFile] = useState<File | null>(null)
  const [preview, setPreview] = useState<CatalogCounts | null>(null)
  const [importResult, setImportResult] = useState<CatalogCounts | null>(null)
  const [pending, setPending] = useState(false)
  const [ratingToken, setRatingToken] = useState('')
  const [ratingTokenConfigured, setRatingTokenConfigured] = useState(tokenConfigured)
  const [ratingTokenMessage, setRatingTokenMessage] = useState('')
  const fileInputRef = useRef<HTMLInputElement>(null)
  const { confirm, showValidation } = useDialog()

  function showError(message: string) {
    const returnFocus = fileInputRef.current
    if (!returnFocus) throw new Error('Campo file del catalogo non disponibile.')
    showValidation({
      title: 'Catalogo non valido',
      message,
      returnFocus,
    })
  }

  async function handlePreview() {
    if (!file) {
      showError('Seleziona un file JSON del catalogo.')
      return
    }
    if (file.size > CATALOG_FILE_MAX_BYTES) {
      showError('Il file supera il limite di 5 MiB.')
      return
    }

    setPending(true)
    try {
      const result = await previewUploadedCatalog(formDataFor(file))
      if (!result.ok) {
        setPreview(null)
        showError(result.error)
        return
      }
      setPreview(result.counts)
      setImportResult(null)
    } finally {
      setPending(false)
    }
  }

  async function handleImport() {
    if (!file || !preview) return

    const confirmed = await confirm({
      title: 'Conferma importazione',
      message: `Inserire ${preview.playersInserted} giocatori e ${preview.tournamentsInserted} tornei? I record esistenti non verranno modificati.`,
    })
    if (!confirmed) return

    setPending(true)
    try {
      const result = await importUploadedCatalog(formDataFor(file))
      if (!result.ok) {
        setPreview(null)
        showError(result.error)
        return
      }
      setImportResult(result.counts)
      setPreview(null)
    } finally {
      setPending(false)
    }
  }

  async function handleBackupDownload() {
    const confirmed = await confirm({
      title: 'Conferma backup SQLite',
      message: 'Il backup include tutti i dati del database, compresi i profili locali e gli account staff. Scaricarlo?',
    })
    if (confirmed) window.location.assign('/api/data/database')
  }

  async function handleRatingTokenSave(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setPending(true)
    setRatingTokenMessage('')
    try {
      const result = await saveRatingTokenAction(ratingToken)
      if (!result.ok) {
        setRatingTokenMessage(result.message)
        return
      }
      setRatingToken('')
      setRatingTokenConfigured(true)
      setRatingTokenMessage('Token salvato nel profilo locale.')
    } finally {
      setPending(false)
    }
  }

  return (
    <div className="space-y-6">
      {!serverManaged && (
        <section aria-labelledby="rating-token-title" className="space-y-4 rounded-lg border bg-white p-5">
          <h2 id="rating-token-title" className="text-xl font-semibold">Token classifica</h2>
          <p role="status" className="text-sm text-slate-700">
            {ratingTokenConfigured ? 'Token configurato nel profilo locale.' : 'Token non configurato.'}
          </p>
          <form onSubmit={handleRatingTokenSave} className="space-y-3">
            <label className="block space-y-2 text-sm font-medium">
              {ratingTokenConfigured ? 'Sostituisci token' : 'Imposta token'}
              <input
                type="password"
                autoComplete="new-password"
                maxLength={512}
                required
                value={ratingToken}
                onChange={event => setRatingToken(event.currentTarget.value)}
                className="block w-full max-w-lg rounded border p-2"
              />
            </label>
            {ratingTokenMessage && <p role="status" className="text-sm text-slate-700">{ratingTokenMessage}</p>}
            <button
              type="submit"
              disabled={pending}
              className="rounded bg-mantis-700 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
            >
              {ratingTokenConfigured ? 'Sostituisci token' : 'Salva token'}
            </button>
          </form>
        </section>
      )}
      <section aria-labelledby="catalog-import-title" className="space-y-4 rounded-lg border bg-white p-5">
        <h2 id="catalog-import-title" className="text-xl font-semibold">Importa catalogo</h2>
        <p className="text-sm text-slate-700">
          Seleziona un catalogo JSON v1. Il limite è 5 MiB; l&apos;anteprima non modifica il database.
        </p>
        <label className="block space-y-2 text-sm font-medium">
          File JSON del catalogo
          <input
            ref={fileInputRef}
            className="block max-w-full rounded border p-2"
            type="file"
            name="catalog"
            accept=".json,application/json"
            onChange={event => {
              setFile(event.currentTarget.files?.[0] ?? null)
              setPreview(null)
              setImportResult(null)
            }}
          />
        </label>
        <button
          type="button"
          disabled={pending}
          onClick={handlePreview}
          className="rounded border border-mantis-700 px-4 py-2 text-sm font-medium text-mantis-800 disabled:opacity-50"
        >
          {pending ? 'Elaborazione…' : 'Anteprima catalogo'}
        </button>
        {preview && (
          <section aria-label="Anteprima importazione" className="space-y-3 rounded bg-slate-50 p-4">
            <p>Giocatori da inserire: {preview.playersInserted} · già presenti: {preview.playersSkipped}</p>
            <p>Tornei da inserire: {preview.tournamentsInserted} · già presenti: {preview.tournamentsSkipped}</p>
            <button
              type="button"
              disabled={pending}
              onClick={handleImport}
              className="rounded bg-mantis-700 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
            >
              Importa catalogo
            </button>
          </section>
        )}
        {importResult && (
          <p role="status" className="rounded bg-green-50 p-3 text-sm text-green-900">
            Import completato. Giocatori inseriti: {importResult.playersInserted}; già presenti: {importResult.playersSkipped}.
            {' '}Tornei inseriti: {importResult.tournamentsInserted}; già presenti: {importResult.tournamentsSkipped}.
          </p>
        )}
      </section>

      <section aria-labelledby="catalog-export-title" className="space-y-3 rounded-lg border bg-white p-5">
        <h2 id="catalog-export-title" className="text-xl font-semibold">Esporta catalogo</h2>
        <p className="text-sm text-slate-700">
          Esporta nomi, UDE ID e dati generali dei tornei, senza profili privati, iscrizioni o risultati.
        </p>
        <a
          href="/api/data/catalog"
          className="inline-block rounded border border-mantis-700 px-4 py-2 text-sm font-medium text-mantis-800"
        >
          Esporta catalogo JSON
        </a>
        <a
          href="https://github.com/GianmarcoRuffi/mantis-downloads/releases/latest/download/mantis-catalog-v1.json"
          className="block text-sm text-mantis-700 underline"
          target="_blank"
          rel="noopener noreferrer"
        >
          Scarica catalogo legacy (GitHub)
        </a>
      </section>

      <section aria-labelledby="database-backup-title" className="space-y-3 rounded-lg border bg-white p-5">
        <h2 id="database-backup-title" className="text-xl font-semibold">Backup database</h2>
        <p className="text-sm text-slate-700">
          Il backup SQLite contiene tutti i dati del database, inclusi profili locali e account staff.
        </p>
        <button
          type="button"
          disabled={!isSqlite}
          onClick={handleBackupDownload}
          className="rounded border border-mantis-700 px-4 py-2 text-sm font-medium text-mantis-800 disabled:cursor-not-allowed disabled:opacity-50"
        >
          Scarica backup SQLite
        </button>
        {!isSqlite && (
          <p role="status" className="text-sm text-amber-800">
            Backup completo disponibile solo con SQLite locale.
          </p>
        )}
      </section>
    </div>
  )
}
