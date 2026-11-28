import { requireStaff } from '@/lib/access'
import { TournamentRatingFields } from '@/components/tournament-rating-fields'
import { createTournament } from '@/lib/actions'
import { TournamentMetadataFields } from '@/components/tournament-metadata-fields'
import { TournamentRoundFields } from '@/components/tournament-round-fields'
import { TOURN_FORMAT, GAMES } from '@/lib/constants'

export default async function NewTournamentPage({
  searchParams: searchParamsPromise,
}: {
  searchParams?: Promise<{ status?: string }>
}) {
  await requireStaff()
  const searchParams = await searchParamsPromise
  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <h1 className="text-3xl font-bold">Nuovo Torneo</h1>

      <form action={createTournament} className="bg-white p-4 sm:p-6 rounded-lg shadow border border-gray-200 space-y-4">
        {searchParams?.status === 'invalid-metadata' && (
          <p role="status" className="rounded border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
            Controlla la località, l&apos;organizzatore e l&apos;elenco degli arbitri.
          </p>
        )}
        <TournamentRatingFields />
        <div>
          <label className="block text-sm font-medium text-gray-700">Nome Torneo</label>
          <input
            type="text"
            name="name"
            required
            className="mt-1 block w-full rounded-md border-gray-300 shadow-sm focus:border-mantis-500 focus:ring-mantis-500 sm:text-sm p-2 border"
          />
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium text-gray-700">Gioco</label>
            <select
              name="gameId"
              className="mt-1 block w-full rounded-md border-gray-300 shadow-sm focus:border-mantis-500 focus:ring-mantis-500 sm:text-sm p-2 border"
            >
              {GAMES.map(g => (
                <option key={g.id} value={g.id}>{g.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700">Formato</label>
            <select
              name="format"
              className="mt-1 block w-full rounded-md border-gray-300 shadow-sm focus:border-mantis-500 focus:ring-mantis-500 sm:text-sm p-2 border"
            >
              <option value={TOURN_FORMAT.CONSTRUCTED}>Costruito</option>
              <option value={TOURN_FORMAT.SEALED}>Sealed Deck</option>
              <option value={TOURN_FORMAT.DRAFT}>Booster Draft</option>
            </select>
          </div>
        </div>

        <TournamentMetadataFields />
        <TournamentRoundFields />

        <div className="pt-4 flex gap-4">
          <button
            type="submit"
            className="bg-mantis-700 text-white px-6 py-2 rounded hover:bg-mantis-800 font-medium"
          >
            Crea
          </button>
          <a
            href="/tournaments"
            className="bg-gray-100 text-gray-800 px-6 py-2 rounded border border-gray-300 hover:bg-gray-200"
          >
            Annulla
          </a>
        </div>
      </form>
    </div>
  )
}
