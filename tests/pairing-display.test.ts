import assert from 'node:assert/strict'
import test from 'node:test'

import { pairingDisplayRows, type PairingMatch } from '../src/lib/pairing-display'

const players = [
  { id: 'z', firstName: 'Anna', lastName: 'Zani' },
  { id: 'b', firstName: 'Lucia', lastName: 'Bianchi' },
  { id: 'a', firstName: 'Andrea', lastName: 'bianchi' },
  { id: 'c', firstName: 'Èlia', lastName: 'Rossi' },
  { id: 'd', firstName: 'Elia', lastName: 'rossi' },
  { id: 'e', firstName: 'Maria', lastName: 'De Luca' },
]
const matches: PairingMatch[] = [
  { id: 'm2', tableNumber: 2, player1Id: 'z', player2Id: 'b', isBye: false, result: 'P2_WIN' },
  { id: 'm1', tableNumber: 1, player1Id: 'c', player2Id: 'a', isBye: false, result: 'PENDING' },
  { id: 'bye', tableNumber: 3, player1Id: 'd', player2Id: null, isBye: true, result: 'P1_WIN' },
  { id: 'placeholder', tableNumber: null, player1Id: 'e', player2Id: null, isBye: false, result: 'PENDING' },
]

test('name view includes both participants, sorts surname/first name and stable IDs, without rewriting matches', () => {
  const originals = structuredClone(matches)
  const rows = pairingDisplayRows(matches, players, 'name')
  assert.deepEqual(rows.map(row => row.playerId), ['a', 'b', 'c', 'd', 'z'])
  assert.equal(new Set(rows.map(row => row.key)).size, rows.length)
  const winner = rows.find(row => row.playerId === 'b')!
  const opponent = rows.find(row => row.playerId === 'z')!
  assert.equal(winner.match, matches[0])
  assert.equal(opponent.match, winner.match)
  assert.equal(winner.match.tableNumber, 2)
  assert.equal(winner.opponentId, 'z')
  assert.equal(opponent.opponentId, 'b')
  assert.equal(winner.winnerId, 'b')
  assert.equal(opponent.winnerId, 'b')
  assert.deepEqual(matches, originals)
})

test('pending filter keeps both perspectives of pending games, BYEs occur once, placeholders stay hidden', () => {
  const pending = pairingDisplayRows(matches, players, 'name', true)
  assert.deepEqual(pending.map(row => row.playerId), ['a', 'c'])
  assert.ok(pending.every(row => row.match === matches[1] && row.winnerId === null))
  const bye = pairingDisplayRows(matches, players, 'name').filter(row => row.match.isBye)
  assert.equal(bye.length, 1)
  assert.equal(bye[0].playerId, 'd')
  assert.equal(bye[0].opponentId, null)
  assert.equal(bye[0].winnerId, 'd')
})

test('table view retains one original perspective per match in table order', () => {
  const rows = pairingDisplayRows(matches, players, 'table')
  assert.deepEqual(rows.map(row => row.match.id), ['m1', 'm2', 'bye'])
  assert.deepEqual(rows.map(row => row.playerId), ['c', 'z', 'd'])
  assert.equal(rows[1].opponentId, 'b')
})

test('both player perspectives retain the absolute winner for either result and never invent a winner for unresolved/drawn games', () => {
  for (const [result, winnerId] of [['P1_WIN', 'z'], ['P2_WIN', 'b'], ['PENDING', null], ['DRAW', null]]) {
    const original = { ...matches[0], result: result! }
    const rows = pairingDisplayRows([original], players, 'name')
    assert.equal(rows.length, 2)
    for (const row of rows) {
      assert.equal(row.winnerId, winnerId)
      assert.equal(row.match, original)
      assert.equal(row.match.player1Id, 'z')
      assert.equal(row.match.player2Id, 'b')
      assert.equal(row.match.result, result)
    }
  }
})
