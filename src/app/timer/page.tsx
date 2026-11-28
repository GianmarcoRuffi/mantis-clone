import Link from 'next/link'
import { notFound } from 'next/navigation'
import { CountdownTimer } from '@/components/countdown-timer'
import { requireStaff } from '@/lib/access'
import { prisma } from '@/lib/db'
import { MAX_TIMER_DURATION_MINUTES } from '@/lib/tournament-timer'

export default async function TimerPage({
  searchParams: searchParamsPromise,
}: {
  searchParams: Promise<{
    tournamentId?: string | string[]
    endsAt?: string | string[]
    audioUnavailable?: string | string[]
  }>
}) {
  await requireStaff()
  const searchParams = await searchParamsPromise
  const tournamentId = typeof searchParams.tournamentId === 'string'
    ? searchParams.tournamentId
    : ''
  const endsAt = typeof searchParams.endsAt === 'string'
    ? Number(searchParams.endsAt)
    : Number.NaN
  const initialNow = Date.now()
  if (
    !tournamentId ||
    !Number.isSafeInteger(endsAt) ||
    endsAt <= 0 ||
    endsAt > initialNow + MAX_TIMER_DURATION_MINUTES * 60_000
  ) {
    notFound()
  }

  const tournament = await prisma.tournament.findUnique({
    where: { id: tournamentId },
    select: { id: true, name: true },
  })
  if (!tournament) notFound()

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Timer torneo</h1>
          <p className="text-slate-600">{tournament.name}</p>
        </div>
        <Link className="rounded border bg-white px-3 py-2 text-sm hover:bg-slate-50" href={`/tournaments/${encodeURIComponent(tournament.id)}`}>
          Torna al torneo
        </Link>
      </div>
      <div className="flex min-h-[calc(100dvh-190px)] items-center justify-center rounded-xl bg-slate-950 px-4 py-10 text-white shadow-lg">
        <CountdownTimer
          endsAt={endsAt}
          initialNow={initialNow}
          audioUnavailable={searchParams.audioUnavailable === '1'}
        />
      </div>
    </section>
  )
}
