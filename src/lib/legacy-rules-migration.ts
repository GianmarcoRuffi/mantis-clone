import { calculateStandings } from './standings'
import { quarterfinalSeeds } from './tournament-rules'
import type { TournamentSnapshotPayload } from './tournament-snapshots'

// Upgrade old web scores (2/0 and mock 2/1) by their saved outcome.
// Preserve match IDs, participants, winners, drop state and existing playoff seeds.
export function alignLegacyRules(payload: TournamentSnapshotPayload): TournamentSnapshotPayload {
  const matches = payload.matches.map(match => {
    const [gamesWon1, gamesWon2] = match.result === 'PENDING' ? [0, 0]
      : match.isBye || match.result === 'P1_WIN' || match.result === 'BYE' ? [1, 0]
        : match.result === 'P2_WIN' ? [0, 1]
          : match.result === 'DRAW' ? [1, 1] : [match.gamesWon1, match.gamesWon2]
    return { ...match, gamesWon1, gamesWon2 }
  })
  const calculatedByRound = new Map(Array.from(new Set(payload.standings.map(s => s.roundNumber))).map(round => [
    round,
    new Map(calculateStandings(payload.enrollments.map(e => e.playerId), matches.filter(m => m.roundNumber <= round))
      .map(({ history: _history, ...standing }, index) => [standing.playerId, { ...standing, rank: index + 1 }])),
  ]))
  const seeds = new Map(payload.playoffSeeds?.map(s => [s.playerId, s.seed]))
  return {
    ...payload,
    matches,
    standings: payload.standings.map(s => ({ ...s, ...calculatedByRound.get(s.roundNumber)?.get(s.playerId) })),
    playoffMatches: payload.playoffMatches?.map(m => {
      if (m.stage !== 1) return m
      const pair = [seeds.get(m.player1Id), seeds.get(m.player2Id)]
      const index = quarterfinalSeeds.findIndex(([a, b]) => pair.includes(a) && pair.includes(b))
      return index < 0 ? m : { ...m, tableNumber: index + 1 }
    }),
  }
}
