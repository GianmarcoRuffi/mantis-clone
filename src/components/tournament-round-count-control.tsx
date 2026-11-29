'use client'

import { useState } from 'react'

export function TournamentRoundCountControl({
  initialMode = 'AUTO',
  initialRoundCount = 4,
  compact = false,
}: {
  initialMode?: 'AUTO' | 'MANUAL'
  initialRoundCount?: number
  compact?: boolean
}) {
  const [mode, setMode] = useState(initialMode)
  const [roundCount, setRoundCount] = useState(initialRoundCount)
  function updateRoundCount(value: string) {
    const next = Number(value)
    if (Number.isInteger(next) && next >= 1) setRoundCount(next)
  }
  const control = compact
    ? 'w-20 rounded border p-2'
    : 'mt-1 block w-full rounded-md border border-gray-300 p-2 text-sm'

  return (
    <div className={compact ? 'flex flex-wrap items-center gap-2' : 'space-y-2'}>
      <label className={compact ? 'flex items-center gap-2' : 'block'}>
        {!compact && 'Round totali '}
        <select
          aria-label="Modalità turni"
          className={compact ? 'rounded border p-2' : 'mt-1 block w-full rounded-md border border-gray-300 p-2 text-sm'}
          name="roundCountMode"
          value={mode}
          onChange={event => setMode(event.target.value as 'AUTO' | 'MANUAL')}
        >
          <option value="AUTO">{compact ? 'Automatici' : 'Automatici dagli iscritti'}</option>
          <option value="MANUAL">{compact ? 'Personalizzati' : 'Personalizzati (numero sotto)'}</option>
        </select>
      </label>
      {mode === 'AUTO' ? (
        <>
          <input
            aria-label="Numero turni personalizzato"
            className={control}
            type="number"
            min="1"
            disabled
            value={roundCount}
            onChange={event => updateRoundCount(event.target.value)}
          />
          <input type="hidden" name="roundCount" value={roundCount} />
        </>
      ) : (
        <input
          aria-label="Numero turni personalizzato"
          className={control}
          type="number"
          name="roundCount"
          value={roundCount}
          min="1"
          required
          onChange={event => updateRoundCount(event.target.value)}
        />
      )}
    </div>
  )
}
