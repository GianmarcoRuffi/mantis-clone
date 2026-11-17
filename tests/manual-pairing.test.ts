import assert from 'node:assert/strict'
import test from 'node:test'
import { isValidManualPairingDraft, manualPairingFingerprint, parseManualPairingDraft } from '../src/lib/manual-pairing'

const matches = [
  { id: 'm1', roundNumber: 1, tableNumber: 2, player1Id: 'a', player2Id: 'b', isBye: false, isManual: false,
    result: 'P1_WIN', gamesWon1: 1, gamesWon2: 0 },
  { id: 'm2', roundNumber: 1, tableNumber: 5, player1Id: 'c', player2Id: 'd', isBye: false, isManual: false,
    result: 'PENDING', gamesWon1: 0, gamesWon2: 0 },
]
const state = { progress: 'ACTIVE', currentRound: 1, enrollments: ['a', 'b', 'c', 'd'].map(playerId =>
  ({ playerId, dropped: false, droppedRound: null as number | null })) }
const originalDraft = matches.map(m => ({ id: m.id, tableNumber: m.tableNumber, player1Id: m.player1Id,
  player2Id: m.player2Id, isBye: m.isBye }))

test('manual draft baseline is independent of query order and detects changes to results, drop and round state', () => {
  const baseline = manualPairingFingerprint(matches, state)
  assert.equal(manualPairingFingerprint([...matches].reverse(), { ...state, enrollments: [...state.enrollments].reverse() }), baseline)
  assert.notEqual(manualPairingFingerprint([{ ...matches[0], result: 'P2_WIN' }, matches[1]], state), baseline)
  assert.notEqual(manualPairingFingerprint(matches, { ...state, enrollments: [{ ...state.enrollments[0], dropped: true }, ...state.enrollments.slice(1)] }), baseline)
  assert.notEqual(manualPairingFingerprint(matches, { ...state, currentRound: 2 }), baseline)
  assert.notEqual(manualPairingFingerprint(matches, { ...state, progress: 'FINISHED' }), baseline)
})

test('manual drafts preserve intact pairings and allow complete rematches or residual BYEs', () => {
  assert.equal(isValidManualPairingDraft(originalDraft, matches), true)
  assert.equal(isValidManualPairingDraft([
    { tableNumber: null, player1Id: 'a', player2Id: 'c', isBye: false },
    { tableNumber: null, player1Id: 'b', player2Id: null, isBye: false },
    { tableNumber: null, player1Id: 'd', player2Id: null, isBye: false },
  ], matches), true)
  const technical = { ...matches[0], player2Id: null, tableNumber: null, result: 'P2_WIN', gamesWon1: 0, gamesWon2: 1 }
  assert.equal(isValidManualPairingDraft([{ id: technical.id, tableNumber: null, player1Id: 'a', player2Id: null, isBye: false }], [technical]), true)
})

test('manual drafts reject duplicated, missing and foreign players and unsafe identity reuse', () => {
  assert.equal(isValidManualPairingDraft([originalDraft[0]], matches), false)
  assert.equal(isValidManualPairingDraft([originalDraft[0], { ...originalDraft[1], player1Id: 'a' }], matches), false)
  assert.equal(isValidManualPairingDraft([originalDraft[0], { ...originalDraft[1], player1Id: 'outside' }], matches), false)
  assert.equal(isValidManualPairingDraft([originalDraft[0], { ...originalDraft[1], tableNumber: 2 }], matches), false)
  assert.equal(isValidManualPairingDraft([{ ...originalDraft[0], id: 'foreign-match' }, originalDraft[1]], matches), false)
  assert.equal(isValidManualPairingDraft([{ ...originalDraft[0], tableNumber: 8 }, originalDraft[1]], matches), false)
  assert.equal(isValidManualPairingDraft([{ ...originalDraft[0], player1Id: 'b', player2Id: 'a' }, originalDraft[1]], matches), false)
})

test('manual draft parser rejects malformed values and inconsistent BYEs', () => {
  assert.deepEqual(parseManualPairingDraft(JSON.stringify(originalDraft)), originalDraft)
  for (const value of ['no json', '{}', '[null]', '[1]', JSON.stringify([{ ...originalDraft[0], tableNumber: -1 }]),
    JSON.stringify([{ ...originalDraft[0], isBye: true }]), JSON.stringify([{ ...originalDraft[0], player1Id: '' }])]) {
    assert.equal(parseManualPairingDraft(value), null)
  }
})
