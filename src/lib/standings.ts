import { MATCH_RESULT } from './constants'

interface MatchData {
  player1Id: string | null
  player2Id: string | null
  result: string
  gamesWon1: number
  gamesWon2: number
  isBye: boolean
  roundNumber: number
}

type PlayerAccumulator = {
  playerId: string
  matchPoints: number
  gamesWon: number
  gamesLost: number
  gamesDrawn: number
  wins: number
  losses: number
  opponents: Array<string | null>
  history: string[]
  lostRounds: number[]
}

export type CalculatedStanding = {
  playerId: string
  matchPoints: number
  tiebreaker1: number
  tiebreaker2: number
  tiebreaker3: number
  gamesWon: number
  gamesLost: number
  gamesDrawn: number
  history: string[]
}

export function compareCalculatedStandings(a: CalculatedStanding, b: CalculatedStanding) {
  if (b.matchPoints !== a.matchPoints) return b.matchPoints - a.matchPoints
  if (b.tiebreaker1 !== a.tiebreaker1) return b.tiebreaker1 - a.tiebreaker1
  if (b.tiebreaker2 !== a.tiebreaker2) return b.tiebreaker2 - a.tiebreaker2
  return b.tiebreaker3 - a.tiebreaker3
}

// MatchPts is the sum of GamesWon, not a separate 3/1/0 match award.
// The active round contributes only once every result is entered, as in PlayerClass.
export function calculateStandings(enrollments: string[], matches: MatchData[]) {
  const players = Object.fromEntries(enrollments.map(playerId => [playerId, {
    playerId, matchPoints: 0, gamesWon: 0, gamesLost: 0, gamesDrawn: 0,
    wins: 0, losses: 0, opponents: [], history: [], lostRounds: [],
  }])) as Record<string, PlayerAccumulator>
  const activeRound = Math.max(0, ...matches.map(m => m.roundNumber))
  const activeIncomplete = matches.some(m => m.roundNumber === activeRound && m.result === MATCH_RESULT.PENDING)

  for (const match of matches) {
    if (match.result === MATCH_RESULT.PENDING || (activeIncomplete && match.roundNumber === activeRound)) continue
    for (const [playerId, opponentId, won, lost] of [
      [match.player1Id, match.isBye ? 'BYE' : match.player2Id, match.gamesWon1, match.gamesWon2],
      [match.player2Id, match.player1Id, match.gamesWon2, match.gamesWon1],
    ] as const) {
      if (!playerId || !players[playerId]) continue
      const player = players[playerId]
      player.matchPoints += won
      player.gamesWon += won
      player.gamesLost += lost
      if (won > lost) player.wins++
      if (won < lost) { player.losses++; player.lostRounds.push(match.roundNumber) }
      if (opponentId) {
        player.history.push(opponentId)
        player.opponents.push(opponentId)
      }
    }
  }

  const tiebreaker1ByPlayer = Object.values(players).reduce((acc, player) => {
    acc[player.playerId] = player.opponents.reduce((sum, opponentId) => {
      if (!opponentId || !players[opponentId]) {
        return sum
      }

      const opponentContribution = Math.max(-3, players[opponentId].wins - players[opponentId].losses)
      return sum + opponentContribution
    }, 0)

    return acc
  }, {} as Record<string, number>)

  const finalStandings: CalculatedStanding[] = Object.values(players).map((player) => ({
    playerId: player.playerId,
    matchPoints: player.matchPoints,
    tiebreaker1: tiebreaker1ByPlayer[player.playerId] ?? 0,
    tiebreaker2: player.opponents.reduce((sum, opponentId) => {
      if (!opponentId) {
        return sum
      }

      return sum + (tiebreaker1ByPlayer[opponentId] ?? 0)
    }, 0),
    tiebreaker3: player.lostRounds.reduce((sum, roundNumber) => sum + roundNumber * roundNumber, 0),
    gamesWon: player.gamesWon,
    gamesLost: player.gamesLost,
    gamesDrawn: player.gamesDrawn,
    history: player.history,
  }))

  return finalStandings.sort(compareCalculatedStandings)
}
