import { requireStaff } from '@/lib/access'
import { NextRequest } from 'next/server'
import { prisma } from '@/lib/db'
import { calculateStandings } from '@/lib/standings'
import { createTournamentPdf, type TournamentPdf } from '@/lib/tournament-pdf'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest, { params: paramsPromise }: { params: Promise<{ id: string }> }) {
  const params = await paramsPromise
  await requireStaff()
  const kind = request.nextUrl.searchParams.get('type')
  if (kind !== 'pairings' && kind !== 'standings' && kind !== 'playoff') return new Response('Tipo PDF non valido.', { status: 400 })
  const tournament = await prisma.tournament.findUnique({ where: { id: params.id }, include: { enrollments: { include: { player: true } }, matches: true } })
  if (!tournament) return new Response('Torneo non trovato.', { status: 404 })
  if (kind === 'playoff') {
    const stage = Number(request.nextUrl.searchParams.get('stage'))
    if (![1,2,3].includes(stage)) return new Response('Fase non valida.', { status: 400 })
    const matches = await prisma.playoffMatch.findMany({ where: { tournamentId: params.id, stage }, orderBy: { tableNumber: 'asc' } })
    if (!matches.length) return new Response('Fase non disponibile.', { status: 404 })
    const name = (id: string) => { const p = tournament.enrollments.find(e => e.playerId === id)?.player; return p ? `${p.lastName} ${p.firstName}` : '-' }
    const pdf = await createTournamentPdf({ title: tournament.name, subtitle: ['Quarti di finale', 'Semifinali', 'Finale'][stage-1], headers: ['Tavolo','Giocatore','Avversario','Vincitore'], widths: [.1,.3,.3,.3], rows: matches.map(m => [{ text: String(m.tableNumber) }, { text: name(m.player1Id), winner: m.winnerId === m.player1Id }, { text: name(m.player2Id), winner: m.winnerId === m.player2Id }, { text: m.winnerId ? name(m.winnerId) : 'Non riportato' }]) })
    return new Response(new Uint8Array(pdf), { headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="top8-fase-${stage}.pdf"`, 'Cache-Control': 'no-store' } })
  }
  const round = Number(request.nextUrl.searchParams.get('round') ?? tournament.currentRound)
  if (!Number.isSafeInteger(round) || round < 1 || !tournament.matches.some(m => m.roundNumber === round)) return new Response('Turno non disponibile.', { status: 400 })
  const players = new Map(tournament.enrollments.map(e => [e.playerId, e]))
  const name = (id: string | null) => { const p = id ? players.get(id)?.player : undefined; return p ? `${p.lastName} ${p.firstName}` : '-' }
  let exportedRound = round
  let data: TournamentPdf
  if (kind === 'pairings') {
    data = { title: tournament.name, subtitle: `Abbinamenti - Round ${round}`, headers: ['Tavolo', 'Giocatore', 'Avversario', 'Risultato'], widths: [.1, .31, .31, .28], rows: tournament.matches.filter(m => m.roundNumber === round && (m.player2Id || m.isBye)).sort((a,b) => (a.tableNumber ?? 99999) - (b.tableNumber ?? 99999)).map(m => [
      { text: String(m.tableNumber ?? '-') },
      { text: name(m.player1Id), winner: m.result === 'P1_WIN', dropped: players.get(m.player1Id ?? '')?.dropped },
      { text: m.isBye ? 'BYE' : name(m.player2Id), winner: m.result === 'P2_WIN', dropped: players.get(m.player2Id ?? '')?.dropped },
      { text: m.isBye ? 'BYE' : m.result === 'P1_WIN' ? `Vince ${name(m.player1Id)}` : m.result === 'P2_WIN' ? `Vince ${name(m.player2Id)}` : m.result === 'PENDING' ? 'Non riportato' : 'Risultato storico non supportato' },
    ]) }
  } else {
    exportedRound = Array.from(new Set(tournament.matches.map(m => m.roundNumber))).sort((a,b) => b-a).find(r => r <= round && tournament.matches.filter(m => m.roundNumber === r).every(m => m.result !== 'PENDING')) ?? 0
    if (!exportedRound) return new Response('Nessun turno completo per la classifica.', { status: 400 })
    const standings = calculateStandings(Array.from(players.keys()), tournament.matches.filter(m => m.roundNumber <= exportedRound))
    data = { title: tournament.name, subtitle: `Classifica - Situazione dopo il round ${exportedRound}`, headers: ['#', 'Giocatore', 'Pts', 'T1', 'T2', 'T3'], widths: [.07,.45,.12,.12,.12,.12], rows: standings.map((s,i) => [String(i+1),name(s.playerId),String(s.matchPoints),...[s.tiebreaker1,s.tiebreaker2,s.tiebreaker3].map(n => n > 0 ? `+${n}` : String(n))].map(text => ({ text }))) }
  }
  const pdf = await createTournamentPdf(data)
  return new Response(new Uint8Array(pdf), { headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="${kind === 'pairings' ? 'abbinamenti' : 'classifica'}-round-${exportedRound}.pdf"`, 'Cache-Control': 'no-store' } })
}
