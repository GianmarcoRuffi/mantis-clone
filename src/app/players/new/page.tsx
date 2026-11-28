import { requireStaff } from '@/lib/access'
import { createPlayer } from '@/lib/actions'
import { INVALID_UDE_ID_MESSAGE, OFFICIAL_UDE_ID_PATTERN, OPTIONAL_UDE_ID_HINT } from '@/lib/ude-id'
import { PlayerProfileFields } from '@/components/player-profile-fields'

export default async function NewPlayerPage({ searchParams: searchParamsPromise }: { searchParams?: Promise<{ status?: string }> }) {
  const searchParams = await searchParamsPromise
  await requireStaff()
  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <h1 className="text-3xl font-bold">Nuovo Giocatore</h1>

      <form action={createPlayer} className="bg-white p-6 rounded-lg shadow border border-gray-200 space-y-4">
        <div>
          <label className="block text-sm font-medium text-gray-700">Nome</label>
          <input
            type="text"
            name="firstName"
            required
            className="mt-1 block w-full rounded-md border-gray-300 shadow-sm focus:border-mantis-500 focus:ring-mantis-500 sm:text-sm p-2 border"
          />
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700">Cognome</label>
          <input
            type="text"
            name="lastName"
            required
            className="mt-1 block w-full rounded-md border-gray-300 shadow-sm focus:border-mantis-500 focus:ring-mantis-500 sm:text-sm p-2 border"
          />
        </div>

        <div>
          <label htmlFor="udeId" className="block text-sm font-medium text-gray-700">UDE / Konami ID (opzionale)</label>
          <input
            id="udeId"
            type="text"
            name="udeId"
            inputMode="numeric"
            pattern={OFFICIAL_UDE_ID_PATTERN}
            aria-describedby="udeId-hint"
            className="mt-1 block w-full rounded-md border-gray-300 shadow-sm focus:border-mantis-500 focus:ring-mantis-500 sm:text-sm p-2 border"
          />
          <p id="udeId-hint" className="mt-1 text-sm text-gray-600">{OPTIONAL_UDE_ID_HINT}</p>
          {searchParams?.status === 'invalid-ude-id' && (
            <p role="alert" className="mt-1 text-sm text-red-700">{INVALID_UDE_ID_MESSAGE}</p>
          )}
        </div>

        {searchParams?.status === 'invalid-player-profile' && (
          <p role="alert" className="text-sm text-red-700">Verifica la data di nascita e i dati anagrafici selezionati.</p>
        )}

        <PlayerProfileFields defaultOpen />

        <div className="pt-4 flex gap-4">
          <button
            type="submit"
            className="bg-mantis-700 text-white px-6 py-2 rounded hover:bg-mantis-800 font-medium"
          >
            Salva
          </button>
          <a
            href="/players"
            className="bg-gray-100 text-gray-800 px-6 py-2 rounded border border-gray-300 hover:bg-gray-200"
          >
            Annulla
          </a>
        </div>
      </form>
    </div>
  )
}
