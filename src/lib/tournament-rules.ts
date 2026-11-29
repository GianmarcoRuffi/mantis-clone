export function automaticRounds(players: number) {
  if (players <= 2) return 1
  if (players === 3) return 2
  return Math.min(11, Math.max(3, Math.ceil(Math.log2(players))))
}
export const quarterfinalSeeds = [[1, 8], [4, 5], [2, 7], [3, 6]] as const
export function nextPlayoffPairs(winners: string[], stage: number) {
  return stage === 1 ? [[winners[0], winners[1]], [winners[2], winners[3]]] : [[winners[0], winners[1]]]
}

export function eliminationRounds(players: number) {
  return Math.ceil(Math.log2(Math.max(1, players)))
}

export function lateEnrollmentAllowed(tournament: {
  type: string
  progress: string
  currentRound: number
  roundCount: number
  swissFinalized: boolean
  standings: { roundNumber: number }[]
  matches: { roundNumber: number }[]
}) {
  if (
    tournament.type !== 'SWISS' ||
    tournament.progress !== 'ACTIVE' ||
    tournament.swissFinalized ||
    tournament.currentRound <= 0 ||
    tournament.currentRound >= tournament.roundCount
  ) return false
  if (!tournament.standings.some(standing => standing.roundNumber === tournament.currentRound)) return false
  return !tournament.matches.some(match => match.roundNumber === tournament.currentRound + 1)
}

type EliminationMatch = {
  roundNumber: number
  tableNumber: number | null
  player1Id: string | null
  player2Id: string | null
  result: string
}

export function eliminationEntrants(tournament: {
  currentRound: number
  enrollments: { playerId: string; dropped: boolean }[]
  matches: EliminationMatch[]
}) {
  const active = new Set(tournament.enrollments.filter(e => !e.dropped).map(e => e.playerId))
  if (!tournament.currentRound) return [...active]
  // Older tournaments may have paired a defeated player again under Swiss rules.
  for (const m of tournament.matches) {
    const loser = m.result === 'P1_WIN' ? m.player2Id : m.result === 'P2_WIN' ? m.player1Id : null
    if (loser) active.delete(loser)
  }
  return tournament.matches.filter(m => m.roundNumber === tournament.currentRound)
    .sort((a, b) => (a.tableNumber ?? 0) - (b.tableNumber ?? 0))
    .flatMap(m => {
      const winner = m.result === 'P1_WIN' ? m.player1Id : m.result === 'P2_WIN' ? m.player2Id : null
      return winner && active.delete(winner) ? [winner] : []
    })
}

export function eliminationPairings(entrants: string[], firstRound: boolean) {
  const players = [...entrants]
  if (firstRound) {
    for (let i = players.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1))
      const picked = players[j]
      players[j] = players[i]
      players[i] = picked
    }
  }
  const byes = 2 ** eliminationRounds(players.length) - players.length
  const pairs: { player1Id: string; player2Id: string | null; isBye: boolean }[] = []
  // Fill the bracket to the next power of two so later stages halve cleanly.
  for (let i = 0; i < players.length;) {
    const player1Id = players[i++]
    const player2Id: string | null = pairs.length < byes ? null : players[i++]
    pairs.push({ player1Id, player2Id, isBye: player2Id === null })
  }
  return pairs
}
