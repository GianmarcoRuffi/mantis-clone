import { requireStaff } from '@/lib/access'
import Link from 'next/link'
import { notFound } from 'next/navigation'

import { updatePlayer } from '@/lib/actions'
import { prisma } from '@/lib/db'
import { INVALID_UDE_ID_MESSAGE, isOfficialUdeId, isTemporaryUdeId, OFFICIAL_UDE_ID_PATTERN, OPTIONAL_UDE_ID_HINT } from '@/lib/ude-id'
import { PlayerProfileFields } from '@/components/player-profile-fields'

export default async function EditPlayerPage({
  params: paramsPromise,
  searchParams: searchParamsPromise,
}: {
  params: Promise<{ id: string }>
  searchParams?: Promise<{ status?: string }>
}) {
  const params = await paramsPromise
  const searchParams = await searchParamsPromise
  await requireStaff()
  const player = await prisma.player.findUnique({
    where: { id: params.id },
  })

  if (!player) {
    notFound()
  }

  const currentId = player.udeId ?? ''
  let pattern: string | undefined = OFFICIAL_UDE_ID_PATTERN
  if (isTemporaryUdeId(currentId)) pattern += `|${currentId}`
  else if (currentId && !isOfficialUdeId(currentId)) pattern = undefined

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <h1 className="text-3xl font-bold">Modifica Giocatore</h1>

      <form action={updatePlayer} className="space-y-4 rounded-lg border border-gray-200 bg-white p-6 shadow">
        <input type="hidden" name="playerId" value={player.id} />

        <div>
          <label className="block text-sm font-medium text-gray-700">Nome</label>
          <input
            type="text"
            name="firstName"
            required
            defaultValue={player.firstName}
            className="mt-1 block w-full rounded-md border border-gray-300 p-2 text-sm shadow-sm focus:border-mantis-500 focus:ring-mantis-500"
          />
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700">Cognome</label>
          <input
            type="text"
            name="lastName"
            required
            defaultValue={player.lastName}
            className="mt-1 block w-full rounded-md border border-gray-300 p-2 text-sm shadow-sm focus:border-mantis-500 focus:ring-mantis-500"
          />
        </div>

        <div>
          <label htmlFor="udeId" className="block text-sm font-medium text-gray-700">UDE / Konami ID (opzionale)</label>
          <input
            id="udeId"
            type="text"
            name="udeId"
            defaultValue={currentId}
            inputMode="numeric"
            pattern={pattern}
            aria-describedby="udeId-hint"
            className="mt-1 block w-full rounded-md border border-gray-300 p-2 text-sm shadow-sm focus:border-mantis-500 focus:ring-mantis-500"
          />
          <p id="udeId-hint" className="mt-1 text-sm text-gray-600">{OPTIONAL_UDE_ID_HINT}</p>
          {searchParams?.status === 'invalid-ude-id' && (
            <p role="alert" className="mt-1 text-sm text-red-700">{INVALID_UDE_ID_MESSAGE}</p>
          )}
        </div>

        {searchParams?.status === 'invalid-player-profile' && (
          <p role="alert" className="text-sm text-red-700">Verifica la data di nascita e i dati anagrafici selezionati.</p>
        )}

        <PlayerProfileFields profile={player} defaultOpen />

        <div className="flex gap-4 pt-4">
          <button
            type="submit"
            className="rounded bg-mantis-700 px-6 py-2 font-medium text-white hover:bg-mantis-800"
          >
            Modifica
          </button>
          <Link
            href="/players"
            className="rounded border border-gray-300 bg-gray-100 px-6 py-2 text-gray-800 hover:bg-gray-200"
          >
            Annulla
          </Link>
        </div>
      </form>
    </div>
  )
}
