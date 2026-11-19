import { requireStaff } from '@/lib/access'
import { randomUUID } from 'node:crypto'
import { ConfirmSubmitButton } from '@/components/confirm-submit-button'
import { StatusToast } from '@/components/status-toast'
import { deletePlayer } from '@/lib/actions'
import { TOURN_PROGRESS } from '@/lib/constants'
import { prisma } from '@/lib/db'
import Link from 'next/link'
import { Pagination } from '@/components/pagination'
import { ScrollRegion } from '@/components/scroll-region'
import { paginate, PAGE_SIZE } from '@/lib/pagination'

export default async function PlayersPage({
  searchParams: searchParamsPromise,
}: {
  searchParams?: Promise<{ q?: string; status?: string; page?: string }>
}) {
  const searchParams = await searchParamsPromise
  await requireStaff()
  const query = searchParams?.q?.trim() ?? ''
  const status = searchParams?.status

  const allPlayers = await prisma.player.findMany({
    orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }, { id: 'asc' }],
    select: { id: true, lastName: true, firstName: true, udeId: true },
  })

  const tokens = query.toLocaleLowerCase().split(/\s+/)
  const filteredPlayers = allPlayers.filter(p => tokens.every(t => `${p.lastName} ${p.firstName} ${p.udeId ?? ''}`.toLocaleLowerCase().includes(t)))
  const { page, pageCount, skip } = paginate(filteredPlayers.length, searchParams?.page)
  const players = await prisma.player.findMany({
    where: { id: { in: filteredPlayers.slice(skip, skip + PAGE_SIZE).map(p => p.id) } },
    orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }, { id: 'asc' }],
    include: {
      enrollments: {
        where: {
          tournament: {
            progress: TOURN_PROGRESS.ACTIVE,
          },
        },
        select: { id: true },
      },
    },
  })

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap justify-between items-center gap-3">
        <h1 className="text-3xl font-bold">Giocatori</h1>
        <Link
          href="/players/new"
          className="bg-mantis-700 text-white px-4 py-2 rounded hover:bg-mantis-800"
        >
          Aggiungi Giocatore
        </Link>
      </div>

      {status === 'player-deleted' && (
        <StatusToast key={randomUUID()} message="Giocatore eliminato correttamente." />
      )}

      {status === 'player-active-tournament' && (
        <StatusToast key={randomUUID()} tone="warning" message="Non puoi eliminare un giocatore presente in un torneo attivo." />
      )}

      <form className="flex flex-col gap-3 rounded-lg border border-gray-200 bg-white p-4 shadow sm:flex-row sm:items-end">
        <div className="flex-1">
          <label htmlFor="q" className="block text-sm font-medium text-gray-700">
            Cerca giocatore
          </label>
          <input
            list="player-suggestions"
            id="q"
            type="text"
            name="q"
            defaultValue={query}
            placeholder="Nome, cognome o UDE ID"
            className="mt-1 block w-full rounded-md border border-gray-300 p-2 text-sm shadow-sm focus:border-mantis-500 focus:ring-mantis-500"
          />
        </div>
        <datalist id="player-suggestions">{allPlayers.map(p => <option key={p.id} value={`${p.lastName} ${p.firstName}`} label={p.udeId ?? undefined} />)}</datalist>
        <div className="flex gap-2">
          <button
            type="submit"
            className="rounded bg-mantis-700 px-4 py-2 text-white hover:bg-mantis-800"
          >
            Cerca
          </button>
          <Link
            href="/players"
            className="rounded border border-gray-300 bg-gray-100 px-4 py-2 text-gray-800 hover:bg-gray-200"
          >
            Reset
          </Link>
        </div>
      </form>

      <ScrollRegion label="Elenco giocatori" bottomSpace={112} className="bg-white rounded-lg shadow border border-gray-200">
        <table className="min-w-full divide-y divide-gray-200">
          <thead className="bg-gray-50">
            <tr>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                Cognome
              </th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                Nome
              </th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                UDE ID
              </th>
              <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">
                Azioni
              </th>
            </tr>
          </thead>
          <tbody className="bg-white divide-y divide-gray-200">
            {players.map((p) => (
              <tr key={p.id}>
                <td className="px-6 py-4 whitespace-nowrap">{p.lastName}</td>
                <td className="px-6 py-4 whitespace-nowrap">{p.firstName}</td>
                <td className="px-6 py-4 whitespace-nowrap text-gray-500">
                  {p.udeId || '-'}
                </td>
                <td className="px-6 py-4 whitespace-nowrap text-right">
                  <div className="flex items-center justify-end gap-3">
                    <Link
                      href={`/players/${p.id}/edit`}
                      className="font-medium text-mantis-700 hover:text-mantis-900"
                    >
                      Modifica
                    </Link>

                    {p.enrollments.length > 0 ? (
                      <span className="text-xs text-amber-700">In torneo attivo</span>
                    ) : (
                      <form action={deletePlayer}>
                        <input type="hidden" name="playerId" value={p.id} />
                        <ConfirmSubmitButton
                          type="submit"
                          confirmMessage={`Eliminare ${p.lastName} ${p.firstName}? L'operazione rimuove anche i dati storici collegati ai tornei chiusi.`}
                          className="text-sm font-medium text-red-600 hover:text-red-800"
                        >
                          Elimina
                        </ConfirmSubmitButton>
                      </form>
                    )}
                  </div>
                </td>
              </tr>
            ))}
            {players.length === 0 && (
              <tr>
                <td colSpan={4} className="px-6 py-8 text-center text-gray-500">
                  {query ? 'Nessun giocatore corrisponde alla ricerca.' : 'Nessun giocatore trovato.'}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </ScrollRegion>
      <Pagination page={page} pageCount={pageCount} total={filteredPlayers.length} pathname="/players" query={query} label="giocatori" />
    </div>
  )
}
