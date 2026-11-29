import test from 'node:test'
import assert from 'node:assert/strict'
import { automaticRounds, eliminationRounds, eliminationEntrants, eliminationPairings, lateEnrollmentAllowed, nextPlayoffPairs, quarterfinalSeeds } from '../src/lib/tournament-rules'
import { generatePairings, generatePairingPlan, type PairingPlayer } from '../src/lib/swiss-pairing'

test('soglie Mantis e tornei di prova', () => {
  for (const [n, expected] of [[1,1],[2,1],[3,2],[4,3],[8,3],[9,4],[16,4],[17,5],[32,5],[33,6],[64,6],[65,7],[128,7],[129,8],[256,8],[257,9],[512,9],[513,10],[1024,10],[1025,11]]) assert.equal(automaticRounds(n), expected)
})
const pool = (n: number): PairingPlayer[] => Array.from({ length: n }, (_, i) => ({ playerId: String(i), matchPoints: 0, history: [] }))
const zero = () => 0

test('sorteggia per fasce di punti senza usare gli spareggi e senza mutare gli input', () => {
  const players = pool(6).map((p, i) => ({ ...p, matchPoints: i < 2 ? 2 : 0, tiebreaker1: i * 100 }))
  const before = structuredClone(players)
  const pairs = generatePairings(3, players, zero)
  assert.deepEqual(pairs[0], { player1Id: '0', player2Id: '1', isBye: false })
  assert.deepEqual(players, before)
  assert.deepEqual(generatePairings(3, players, zero), pairs)
  assert.notDeepEqual(generatePairings(3, players, () => .99), pairs)
})

test('scambia un incontro già formato per evitare un avversario ripetuto', () => {
  const players = pool(4)
  players[2].history = ['3']; players[3].history = ['2']
  const result = generatePairingPlan(2, players, zero)
  assert.equal(result.requiresRepair, false)
  assert.deepEqual(result.pairings, [
    { player1Id: '2', player2Id: '1', isBye: false },
    { player1Id: '0', player2Id: '3', isBye: false },
  ])
})

test('evita un secondo BYE tramite scambio a pari punti', () => {
  const players = pool(3)
  players[2].history = ['BYE']
  const result = generatePairingPlan(3, players, zero)
  assert.equal(result.pairings.at(-1)?.player1Id, '0')
  assert.equal(result.pairings.at(-1)?.isBye, true)
  assert.equal(result.requiresRepair, false)
})

test('ricerca ricorsiva e ripetizioni forzate includono ogni giocatore una volta', () => {
  const players = pool(4)
  for (const player of players) player.history = players.filter(p => p !== player).map(p => p.playerId)
  const result = generatePairingPlan(4, players, zero)
  assert.equal(result.method, 'forced')
  assert.equal(result.requiresRepair, true)
  assert.deepEqual(result.pairings.flatMap(p => [p.player1Id, p.player2Id]).sort(), ['0','1','2','3'])
  assert.equal(generatePairingPlan(4, [{ ...players[0], history: ['BYE'] }], zero).requiresRepair, true)
})

test('pool da 20, 30, 50, 60 e dispari: sei turni, Drop e storico BYE', () => {
  let seed = 42
  const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32)
  for (const n of [20, 21, 30, 50, 60]) {
    const players = pool(n)
    for (let round = 1; round <= 6; round++) {
      if (round === 3) players[0].dropped = true
      const result = generatePairingPlan(round, players, random)
      const ids = result.pairings.flatMap(p => p.player2Id ? [p.player1Id, p.player2Id] : [p.player1Id])
      assert.deepEqual(ids.sort(), players.filter(p => !p.dropped).map(p => p.playerId).sort())
      assert.equal(result.pairings.filter(p => p.isBye).length, ids.length % 2)
      assert.equal(result.requiresRepair, false)
      for (const pair of result.pairings) {
        const first = players.find(p => p.playerId === pair.player1Id)!
        first.history.push(pair.player2Id ?? 'BYE'); first.matchPoints++
        if (pair.player2Id) players.find(p => p.playerId === pair.player2Id)!.history.push(first.playerId)
      }
    }
  }
})

test('esclude i Drop e ordina i due giocatori per cognome/nome', () => {
  const pairs = generatePairings(1, [
    { ...pool(1)[0], lastName: 'Zeta', firstName: 'A' },
    { playerId: '1', matchPoints: 0, history: [], lastName: 'Alfa', firstName: 'Z' },
    { playerId: '2', matchPoints: 0, history: [], dropped: true },
  ], zero)
  assert.deepEqual(pairs, [{ player1Id: '1', player2Id: '0', isBye: false }])
  assert.throws(() => generatePairings(1, [pool(1)[0], pool(1)[0]]))
})

test('tabellone originale: ordine dei quarti e avanzamento dei tavoli adiacenti', () => {
  assert.deepEqual(quarterfinalSeeds, [[1,8],[4,5],[2,7],[3,6]])
  assert.deepEqual(nextPlayoffPairs(['1','4','2','3'],1), [['1','4'],['2','3']])
  assert.deepEqual(nextPlayoffPairs(['1','2'],2), [['1','2']])
})

test('il fallback forzato non assegna BYE ai giocatori ritirati (difetto legacy)', () => {
  const players = [
    { playerId: 'P00', matchPoints: 0, history: ['P02'], dropped: true },
    { playerId: 'P01', matchPoints: 2, history: ['P02'] },
    { playerId: 'P02', matchPoints: 3, history: ['P00','P01','BYE'] },
  ]
  const result = generatePairingPlan(5, players, zero)
  assert.equal(result.method, 'forced')
  assert.deepEqual(result.pairings, [{ player1Id: 'P02', player2Id: 'P01', isBye: false }])
})

test('il backtracking dopo un BYE rifiutato mantiene tutti i giocatori attivi', () => {
  // Anonymous synthetic-9-11 from the independent C# differential harness:
  // the unchanged legacy body omits P04 on this input.
  const histories = [
    ['P04','P06','P07','P08'],
    ['BYE','P02','P03','P04','P05','P06','P07','P08'],
    ['P01','BYE','P07','P08'],
    ['P01','BYE','P04','P05','P06','P08'],
    ['P00','P01','P03','BYE','P05','P06','P08'],
    ['P01','P03','P04','P07','P08'],
    ['P00','P01','P03','P04','P07','P08'],
    ['P00','P01','P02','P05','P06'],
    ['P00','P01','P02','P03','P04','P05','P06'],
  ]
  const players = histories.map((history,i) => ({ playerId: `P0${i}`, matchPoints: [0,0,1,2,0,0,2,1,2][i], history, firstName: `Name${i}`, lastName: `Family0${9-i}` }))
  const draws = [.8558591092385385,.5013039052079683,.914672664857523,.13438781706025116,.10141126736363304,.32164750030207634,.028895009081539635,.5469608730520209,.28076538734605205,.23033173982976196,.8052002871472845,.4282570689561951]
  let index = 0
  const result = generatePairingPlan(5, players, () => draws[index++])
  assert.deepEqual(result.pairings.flatMap(m => m.player2Id ? [m.player1Id,m.player2Id] : [m.player1Id]).sort(), players.map(p => p.playerId))
  assert.equal(result.pairings.filter(m => m.isBye).length, 1)
})

test('eliminazione singola: BYE iniziali, soli vincitori e termine dopo la finale', () => {
  for (const size of [2, 3, 4, 5, 8, 13]) {
    const enrollments = pool(size).map(({ playerId }) => ({ playerId, dropped: false }))
    const matches: Parameters<typeof eliminationEntrants>[0]['matches'] = []
    let entrants = eliminationEntrants({ currentRound: 0, enrollments, matches })
    for (let round = 1; round <= eliminationRounds(size); round++) {
      const pairs = eliminationPairings(entrants, round === 1)
      assert.deepEqual(pairs.flatMap(m => m.player2Id ? [m.player1Id, m.player2Id] : [m.player1Id]).sort(), [...entrants].sort())
      assert.equal(pairs.filter(m => m.isBye).length, round === 1 ? 2 ** eliminationRounds(size) - size : 0)
      matches.push(...pairs.map((m, i) => ({ ...m, roundNumber: round, tableNumber: i + 1, result: m.isBye ? 'P1_WIN' : 'P2_WIN' })))
      entrants = eliminationEntrants({ currentRound: round, enrollments, matches })
      assert.deepEqual(entrants, pairs.map(m => m.player2Id ?? m.player1Id))
    }
    assert.equal(entrants.length, 1)
  }
})

test('iscrizione tardiva Swiss ammessa solo dopo un turno completato e prima del successivo', () => {
  const base = {
    type: 'SWISS',
    progress: 'ACTIVE',
    currentRound: 1,
    roundCount: 4,
    swissFinalized: false,
    standings: [{ roundNumber: 1 }],
    matches: [{ roundNumber: 1, result: 'P1_WIN' }],
  }
  assert.equal(lateEnrollmentAllowed(base), true)
  assert.equal(lateEnrollmentAllowed({ ...base, type: 'SINGLE_ELIM' }), false)
  assert.equal(lateEnrollmentAllowed({ ...base, progress: 'FINISHED' }), false)
  assert.equal(lateEnrollmentAllowed({ ...base, currentRound: 0 }), false)
  assert.equal(lateEnrollmentAllowed({ ...base, standings: [] }), false)
  assert.equal(lateEnrollmentAllowed({ ...base, matches: [...base.matches, { roundNumber: 2, result: 'P1_WIN' }] }), false)
  assert.equal(lateEnrollmentAllowed({ ...base, currentRound: 4 }), false)
  assert.equal(lateEnrollmentAllowed({ ...base, swissFinalized: true }), false)
})
