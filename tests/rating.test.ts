import test from 'node:test'
import assert from 'node:assert/strict'
import { transfer } from '../src/lib/rating'
test('trasferimenti UDE calibrati e somma zero', () => {
  for (const [k, gap, win, loss] of [
    [10, 0, 5, 5],
    [10, 150, 6, 4],
    [10, 900, 8, 2],
    [20, 900, 16, 4],
    [30, 900, 24, 6],
    [40, 0, 20, 20],
    [50, 0, 25, 25],
    [10, 20000, 9, 1],
  ]) {
    assert.equal(transfer(2500, 2500 + gap, 1, k), win)
    assert.equal(transfer(2500, 2500 + gap, 0, k), -loss)
    assert.equal(transfer(2500 + gap, 2500, 0, k), -win)
  }
  assert.equal(transfer(2500, 3400, 0.5, 10), 3)
  assert.equal(transfer(2500, 2500, 0.5, 10), 0)
})

import { ratingMatches } from '../src/lib/rating'
test('esporta Swiss e playoff, ignora BYE e turni persi dopo il drop', () => {
  const match = {
    roundNumber: 1,
    tableNumber: 1,
    player1Id: 'A',
    player2Id: 'B',
    isBye: false,
    result: 'DRAW',
  }
  const playoff = {
    tableNumber: 1,
    player1Id: 'A',
    player2Id: 'B',
    winnerId: 'B',
  }
  assert.deepEqual(
    ratingMatches(
      [
        match,
        { ...match, player2Id: null, isBye: true, result: 'BYE' },
        { ...match, player2Id: null, result: 'P2_WIN' },
      ],
      [playoff],
    ),
    [
      ['A', 'B', 0.5],
      ['A', 'B', 0],
    ],
  )
  assert.throws(
    () => ratingMatches([{ ...match, result: 'PENDING' }], []),
    /turno 1, tavolo 1/,
  )
  assert.throws(
    () => ratingMatches([], [{ ...playoff, winnerId: null }]),
    /Playoff incompleto/,
  )
})
