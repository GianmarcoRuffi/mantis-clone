import assert from 'node:assert/strict'
import test from 'node:test'
import { alignLegacyRules } from '../src/lib/legacy-rules-migration'
import type { TournamentSnapshotPayload } from '../src/lib/tournament-snapshots'

function oldState(): TournamentSnapshotPayload {
  return {
    tournament: { currentRound: 1, progress: 'ACTIVE' },
    enrollments: ['A','B','C'].map(playerId => ({ id: playerId, tournamentId: 't', playerId, dropped: playerId === 'C', droppedRound: playerId === 'C' ? 1 : null })),
    matches: [
      { id: 'm1', tournamentId: 't', player1Id: 'A', player2Id: 'B', roundNumber: 1, tableNumber: 1, result: 'P2_WIN', gamesWon1: 1, gamesWon2: 2, isBye: false, isManual: false },
      { id: 'm2', tournamentId: 't', player1Id: 'C', player2Id: null, roundNumber: 1, tableNumber: 2, result: 'P1_WIN', gamesWon1: 2, gamesWon2: 0, isBye: true, isManual: true },
    ],
    standings: ['A','B','C'].map((playerId,i) => ({ id: `s${playerId}`, playerId, tournamentId: 't', roundNumber: 1, matchPoints: 3, gamesWon: 2, gamesLost: 1, gamesDrawn: 0, rank: i+1 })),
    playoffSeeds: Array.from({ length: 8 }, (_, i) => ({ id: `seed${i}`, tournamentId: 't', playerId: String(i+1), seed: i+1 })),
    playoffMatches: [[1,8],[2,7],[3,6],[4,5]].map(([a,b], i) => ({ id: `q${i}`, tournamentId: 't', stage: 1, tableNumber: i+1, player1Id: String(a), player2Id: String(b), winnerId: String(a) })),
  }
}

test('converte vecchi risultati e classifiche senza cambiare identità, vincitori o Drop; idempotente', () => {
  const before = oldState(), untouched = structuredClone(before)
  const after = alignLegacyRules(before)
  assert.deepEqual(before, untouched)
  assert.deepEqual(after.matches.map(m => [m.gamesWon1,m.gamesWon2]), [[0,1],[1,0]])
  assert.deepEqual(after.enrollments, before.enrollments)
  assert.deepEqual(after.matches.map(m => [m.id,m.player1Id,m.player2Id,m.result,m.isManual]), before.matches.map(m => [m.id,m.player1Id,m.player2Id,m.result,m.isManual]))
  assert.deepEqual(after.standings.map(s => [s.id,s.matchPoints]), [['sA',0],['sB',1],['sC',1]])
  assert.deepEqual(alignLegacyRules(after), after)
})

test('riallinea i tavoli dei quarti preservando risultati e semifinali esistenti', () => {
  const before = oldState()
  const semi = { ...before.playoffMatches![0], id: 'semi', stage: 2, player1Id: '1', player2Id: '4', winnerId: '1' }
  before.playoffMatches!.push(semi)
  const after = alignLegacyRules(before)
  assert.deepEqual(after.playoffMatches!.slice(0,4).map(m => m.tableNumber), [1,3,4,2])
  assert.deepEqual(after.playoffMatches!.at(-1), semi)
  assert.deepEqual(after.playoffMatches!.map(m => [m.id,m.winnerId]), before.playoffMatches!.map(m => [m.id,m.winnerId]))
})
