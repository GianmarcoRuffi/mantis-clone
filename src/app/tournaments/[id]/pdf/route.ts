import { requireStaff } from '@/lib/access'
import { NextRequest } from 'next/server'
import { prisma } from '@/lib/db'
import { calculateStandings } from '@/lib/standings'
import { createTournamentPdf, type TournamentPdf } from '@/lib/tournament-pdf'
import { createTournamentRosterPdfData } from '@/lib/tournament-roster-pdf'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const pairingTable = {
  headers: ['Tavolo', 'Giocatore', 'Avversario'],
  widths: [.12, .44, .44],
  compact: true,
}

export async function GET(request: NextRequest, { params: paramsPromise }: { params: Promise<{ id: string }> }) {
  const params = await paramsPromise
  await requireStaff()
  const kind = request.nextUrl.searchParams.get('type')
  if (kind !== 'pairings' && kind !== 'standings' && kind !== 'playoff' && kind !== 'roster') return new Response('Tipo PDF non valido.', { status: 400 })
  const tournament = await prisma.tournament.findUnique({ where: { id: params.id }, include: { enrollments: { include: { player: true } }, matches: true } })
  if (!tournament) return new Response('Torneo non trovato.', { status: 404 })
  const players = new Map(tournament.enrollments.map(e => [e.playerId, e]))
  const name = (id: string | null) => { const p = id ? players.get(id)?.player : undefined; return p ? `${p.lastName} ${p.firstName}` : '-' }
  if (kind === 'roster') {
    const data = createTournamentRosterPdfData(
      tournament.name,
      tournament.enrollments.map(enrollment => ({
        firstName: enrollment.player.firstName,
        lastName: enrollment.player.lastName,
        udeId: enrollment.player.udeId,
        dropped: enrollment.dropped,
        droppedRound: enrollment.droppedRound,
      })),
    )
    const pdf = await createTournamentPdf(data)
    return new Response(new Uint8Array(pdf), { headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': 'attachment; filename="elenco-iscritti.pdf"', 'Cache-Control': 'no-store' } })
  }
  if (kind === 'playoff') {
    const stage = Number(request.nextUrl.searchParams.get('stage'))
    if (![1,2,3].includes(stage)) return new Response('Fase non valida.', { status: 400 })
    const matches = await prisma.playoffMatch.findMany({ where: { tournamentId: params.id, stage }, orderBy: { tableNumber: 'asc' } })
    if (!matches.length) return new Response('Fase non disponibile.', { status: 404 })
    const pdf = await createTournamentPdf({
      ...pairingTable,
      title: tournament.name,
      subtitle: ['Quarti di finale', 'Semifinali', 'Finale'][stage - 1],
      rows: matches.map(m => [
        { text: String(m.tableNumber) },
        { text: name(m.player1Id) },
        { text: name(m.player2Id) },
      ]),
    })
    return new Response(new Uint8Array(pdf), { headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="top8-fase-${stage}.pdf"`, 'Cache-Control': 'no-store' } })
  }
  const round = Number(request.nextUrl.searchParams.get('round') ?? tournament.currentRound)
  if (!Number.isSafeInteger(round) || round < 1 || !tournament.matches.some(m => m.roundNumber === round)) return new Response('Turno non disponibile.', { status: 400 })
  let exportedRound = round
  let data: TournamentPdf
  if (kind === 'pairings') {
    data = {
      ...pairingTable,
      title: tournament.name,
      subtitle: `Abbinamenti - Round ${round}`,
      rows: tournament.matches
        .filter(m => m.roundNumber === round && (m.player2Id || m.isBye))
        .sort((a, b) => (a.tableNumber ?? 99999) - (b.tableNumber ?? 99999))
        .map(m => [
          { text: String(m.tableNumber ?? '-') },
          { text: name(m.player1Id) },
          { text: m.isBye ? 'BYE' : name(m.player2Id) },
        ]),
    }
  } else {
    exportedRound = Array.from(new Set(tournament.matches.map(m => m.roundNumber))).sort((a,b) => b-a).find(r => r <= round && tournament.matches.filter(m => m.roundNumber === r).every(m => m.result !== 'PENDING')) ?? 0
    if (!exportedRound) return new Response('Nessun turno completo per la classifica.', { status: 400 })
    const standings = calculateStandings(Array.from(players.keys()), tournament.matches.filter(m => m.roundNumber <= exportedRound))
    data = { title: tournament.name, subtitle: `Classifica - Situazione dopo il round ${exportedRound}`, headers: ['#', 'Giocatore', 'Pts', 'T1', 'T2', 'T3'], widths: [.07,.45,.12,.12,.12,.12], rows: standings.map((s,i) => [String(i+1),name(s.playerId),String(s.matchPoints),...[s.tiebreaker1,s.tiebreaker2,s.tiebreaker3].map(n => n > 0 ? `+${n}` : String(n))].map(text => ({ text }))) }
  }
  const pdf = await createTournamentPdf(data)
  return new Response(new Uint8Array(pdf), { headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="${kind === 'pairings' ? 'abbinamenti' : 'classifica'}-round-${exportedRound}.pdf"`, 'Cache-Control': 'no-store' } })
}
