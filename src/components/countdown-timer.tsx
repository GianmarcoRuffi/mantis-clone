'use client'

import { useEffect, useRef, useState } from 'react'
import { formatTimerRemaining, getTimerRemainingSeconds } from '@/lib/tournament-timer'
import { playTimerAlarm } from '@/lib/timer-audio'

export function CountdownTimer({
  endsAt,
  initialNow,
  audioUnavailable,
}: {
  endsAt: number
  initialNow: number
  audioUnavailable: boolean
}) {
  const [now, setNow] = useState(initialNow)
  const [audioError, setAudioError] = useState(
    audioUnavailable ? 'Audio non disponibile: verifica le impostazioni del browser.' : '',
  )
  const alarmPlayed = useRef(endsAt <= initialNow)
  const remaining = getTimerRemainingSeconds(endsAt, now)

  useEffect(() => {
    setNow(Date.now())
    const interval = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(interval)
  }, [])

  useEffect(() => {
    if (remaining !== 0 || alarmPlayed.current) return
    alarmPlayed.current = true
    void playTimerAlarm().catch(() => {
      setAudioError('Avviso sonoro bloccato. Verifica le impostazioni audio del browser.')
    })
  }, [remaining])

  return (
    <div className="w-full text-center">
      <p role="status" className="text-sm font-semibold uppercase tracking-[0.3em] text-slate-300">
        {remaining === 0 ? 'Tempo scaduto' : 'Timer in corso'}
      </p>
      <output
        aria-label="Tempo rimanente"
        className="mt-6 block font-mono text-[clamp(5rem,25vw,18rem)] font-bold leading-none tabular-nums"
      >
        {formatTimerRemaining(remaining)}
      </output>
      {audioError && <p role="alert" className="mt-6 text-sm text-amber-200">{audioError}</p>}
    </div>
  )
}
