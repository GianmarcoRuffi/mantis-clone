import type { TournamentPdf } from './tournament-pdf'

export type TournamentRosterEntry = {
  firstName: string
  lastName: string
  udeId: string | null
  dropped: boolean
  droppedRound: number | null
}

export function createTournamentRosterPdfData(
  tournamentName: string,
  entries: TournamentRosterEntry[],
): TournamentPdf {
  const sortedEntries = [...entries].sort(
    (left, right) =>
      left.lastName.localeCompare(right.lastName, 'it') ||
      left.firstName.localeCompare(right.firstName, 'it'),
  )

  return {
    title: tournamentName,
    subtitle: `Elenco iscritti · ${entries.length} ${entries.length === 1 ? 'giocatore' : 'giocatori'}`,
    headers: ['#', 'Cognome', 'Nome', 'ID UDE', 'Stato'],
    widths: [.06, .25, .22, .2, .27],
    compact: true,
    rows: sortedEntries.map((entry, index) => [
      { text: String(index + 1) },
      { text: entry.lastName },
      { text: entry.firstName },
      { text: entry.udeId ?? '-' },
      { text: entry.dropped ? `Ritirato (round ${entry.droppedRound ?? '-'})` : 'Iscritto' },
    ]),
  }
}
