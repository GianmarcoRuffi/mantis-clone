import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import {
  formatTimerRemaining,
  getTimerRemainingSeconds,
  isValidTimerDuration,
  parseActiveTournamentTimer,
} from '../src/lib/tournament-timer'

test('countdown uses an absolute deadline and clamps at zero', () => {
  assert.equal(getTimerRemainingSeconds(6_001, 1_000), 6)
  assert.equal(getTimerRemainingSeconds(1_000, 1_001), 0)
})

test('timer display formats minutes and hours without wrapping', () => {
  assert.equal(formatTimerRemaining(0), '00:00')
  assert.equal(formatTimerRemaining(150), '02:30')
  assert.equal(formatTimerRemaining(3_661), '01:01:01')
})

test('timer accepts only whole durations from one minute through four hours', () => {
  for (const duration of [1, 50, 240]) {
    assert.equal(isValidTimerDuration(duration), true)
  }
  for (const duration of [0, -1, 1.5, 241, Number.NaN]) {
    assert.equal(isValidTimerDuration(duration), false)
  }
})

test('active tournament timer parser accepts exact valid state', () => {
  const timer = {
    tournamentId: 'tournament-1',
    tournamentName: 'Swiss Masters',
    endsAt: 10_000,
    alarmPlayed: false,
  }
  assert.deepEqual(parseActiveTournamentTimer(JSON.stringify(timer)), timer)
})

test('active tournament timer parser rejects malformed or incomplete state', () => {
  for (const value of [
    null,
    '{',
    '[]',
    JSON.stringify({ tournamentId: '', tournamentName: 'Swiss', endsAt: 10_000, alarmPlayed: false }),
    JSON.stringify({ tournamentId: 'tournament-1', tournamentName: '', endsAt: 10_000, alarmPlayed: false }),
    JSON.stringify({ tournamentId: 'tournament-1', tournamentName: 'Swiss', endsAt: 10.5, alarmPlayed: false }),
    JSON.stringify({ tournamentId: 'tournament-1', tournamentName: 'Swiss', endsAt: 0, alarmPlayed: false }),
    JSON.stringify({ tournamentId: 'tournament-1', tournamentName: 'Swiss', endsAt: 10_000, alarmPlayed: 'false' }),
  ]) {
    assert.equal(parseActiveTournamentTimer(value), null)
  }
})

test('round count UI shows the bold label and hides the manual field in AUTO mode', () => {
  const source = readFileSync(
    new URL('../src/components/tournament-round-count-control.tsx', import.meta.url),
    'utf8',
  )
  assert.match(source, /Numero di turni/)
  assert.match(source, /className="font-bold"/)
  assert.doesNotMatch(source, /disabled\s*$/m)
  assert.match(source, /mode === 'AUTO'/)
  assert.match(source, /name="roundCount"/)
})

test('active tournament timer indicator is placed near the top navbar', () => {
  const source = readFileSync(
    new URL('../src/components/tournament-timer-provider.tsx', import.meta.url),
    'utf8',
  )
  assert.doesNotMatch(source, /fixed bottom-/)
  assert.match(source, /fixed left-4 top-20/)
  assert.match(source, /pointer-events-none/)
})
