import { requireStaff } from '@/lib/access'
import { randomUUID } from 'node:crypto'
import { ConfirmSubmitButton } from '@/components/confirm-submit-button'
import { StatusToast } from '@/components/status-toast'
import { deleteTournament } from '@/lib/actions'
import { prisma } from '@/lib/db'
import Link from 'next/link'
import { Pagination } from '@/components/pagination'
import { ScrollRegion } from '@/components/scroll-region'
import { paginate, PAGE_SIZE } from '@/lib/pagination'

export default async function TournamentsPage({
  searchParams: searchParamsPromise,
}: {
  searchParams?: Promise<{ status?: string; page?: string }>
}) {
  const searchParams = await searchParamsPromise
  await requireStaff()
  const status = searchParams?.status

  const total = await prisma.tournament.count()
  const { page, pageCount, skip } = paginate(total, searchParams?.page)
  const tournaments = await prisma.tournament.findMany({
    orderBy: [{ date: 'desc' }, { id: 'asc' }],
    skip,
    take: PAGE_SIZE,
  })

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap justify-between items-center gap-3">
        <h1 className="text-3xl font-bold">Tornei</h1>
        <Link
          href="/tournaments/new"
          className="bg-mantis-700 text-white px-4 py-2 rounded hover:bg-mantis-800"
        >
          Crea Torneo
        </Link>
      </div>

      {status === 'tournament-deleted' && (
        <StatusToast key={randomUUID()} message="Torneo eliminato correttamente." />
      )}

      <ScrollRegion label="Elenco tornei" bottomSpace={112} className="bg-white rounded-lg shadow border border-gray-200">
        <table className="min-w-full divide-y divide-gray-200">
          <thead className="bg-gray-50">
            <tr>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                Nome
              </th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                Tipo
              </th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                Stato
              </th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                Round
              </th>
              <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">
                Azioni
              </th>
            </tr>
          </thead>
          <tbody className="bg-white divide-y divide-gray-200">
            {tournaments.map((t) => (
              <tr key={t.id}>
                <td className="px-6 py-4 whitespace-nowrap font-medium text-gray-900">
                  {t.name}
                </td>
                <td className="px-6 py-4 whitespace-nowrap text-gray-500">
                  {t.type} - {t.format}
                </td>
                <td className="px-6 py-4 whitespace-nowrap">
                  <span className={`px-2 py-1 text-xs rounded-full ${
                    t.progress === 'ACTIVE' ? 'bg-green-100 text-green-800' : 'bg-gray-100 text-gray-800'
                  }`}>
                    {t.progress}
                  </span>
                </td>
                <td className="px-6 py-4 whitespace-nowrap text-gray-500">
                  {t.currentRound} / {t.roundCount}
                </td>
                <td className="px-6 py-4 whitespace-nowrap text-right">
                  <div className="flex items-center justify-end gap-3">
                    <Link
                      href={`/tournaments/${t.id}`}
                      className="font-medium text-mantis-700 hover:text-mantis-900"
                    >
                      Gestisci
                    </Link>

                    <form action={deleteTournament.bind(null, t.id)}>
                      <ConfirmSubmitButton
                        type="submit"
                        confirmMessage={`Eliminare il torneo ${t.name}? Tutti gli iscritti, match, standings e snapshot verranno rimossi.`}
                        className="text-sm font-medium text-red-600 hover:text-red-800"
                      >
                        Elimina
                      </ConfirmSubmitButton>
                    </form>
                  </div>
                </td>
              </tr>
            ))}
            {tournaments.length === 0 && (
              <tr>
                <td colSpan={5} className="px-6 py-8 text-center text-gray-500">
                  Nessun torneo trovato.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </ScrollRegion>
      <Pagination page={page} pageCount={pageCount} total={total} pathname="/tournaments" label="tornei" />
    </div>
  )
}
