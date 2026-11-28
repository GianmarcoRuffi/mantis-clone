import assert from 'node:assert/strict'
import test from 'node:test'
import { parseTournamentMetadata } from '../src/lib/tournament-metadata'

test('parseTournamentMetadata normalizes whitespace and CRLF, preserves referee order, and maps blank values to null', () => {
  assert.deepEqual(parseTournamentMetadata({
    location: '  Sala comunale  ',
    organizer: ' \t ',
    referees: '  Ada Rossi \r\n\r\n Bruno Bianchi\r\nAda Rossi  ',
  }), {
    ok: true,
    value: {
      location: 'Sala comunale',
      organizer: null,
      referees: 'Ada Rossi\nBruno Bianchi\nAda Rossi',
    },
  })
})

test('parseTournamentMetadata rejects non-string and over-limit values with the field name', () => {
  assert.deepEqual(parseTournamentMetadata({
    location: 42,
    organizer: '',
    referees: '',
  }), { ok: false, field: 'location' })

  assert.deepEqual(parseTournamentMetadata({
    location: '',
    organizer: 'x'.repeat(161),
    referees: '',
  }), { ok: false, field: 'organizer' })

  assert.deepEqual(parseTournamentMetadata({
    location: '',
    organizer: '',
    referees: 'x'.repeat(2001),
  }), { ok: false, field: 'referees' })
})
