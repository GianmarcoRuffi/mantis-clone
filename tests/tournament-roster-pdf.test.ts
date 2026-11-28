import assert from 'node:assert/strict'
import test from 'node:test'
import { createTournamentRosterPdfData } from '../src/lib/tournament-roster-pdf'

test('printable roster sorts names and identifies dropped players', () => {
  const data = createTournamentRosterPdfData('Torneo prova', [
    { firstName: 'Marco', lastName: 'Rossi', udeId: 'ID-3', dropped: true, droppedRound: 2 },
    { firstName: 'Luca', lastName: 'Verdi', udeId: null, dropped: false, droppedRound: null },
    { firstName: 'Ada', lastName: 'Bianchi', udeId: 'ID-1', dropped: false, droppedRound: null },
  ])

  assert.equal(data.title, 'Torneo prova')
  assert.equal(data.subtitle, 'Elenco iscritti · 3 giocatori')
  assert.deepEqual(data.rows, [
    [{ text: '1' }, { text: 'Bianchi' }, { text: 'Ada' }, { text: 'ID-1' }, { text: 'Iscritto' }],
    [{ text: '2' }, { text: 'Rossi' }, { text: 'Marco' }, { text: 'ID-3' }, { text: 'Ritirato (round 2)' }],
    [{ text: '3' }, { text: 'Verdi' }, { text: 'Luca' }, { text: '-' }, { text: 'Iscritto' }],
  ])
})

test('printable roster handles an empty enrollment list', () => {
  const data = createTournamentRosterPdfData('Torneo vuoto', [])

  assert.equal(data.subtitle, 'Elenco iscritti · 0 giocatori')
  assert.deepEqual(data.rows, [])
})
