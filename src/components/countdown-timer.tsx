'use client'

import { formatTimerRemaining, getTimerRemainingSeconds } from '@/lib/tournament-timer'
import { useTournamentTimer } from '@/components/tournament-timer-provider'

export function CountdownTimer({
  endsAt,
  initialNow,
  audioUnavailable,
}: {
  endsAt: number
  initialNow: number
  audioUnavailable: boolean
}) {
  const { activeTimer, now, audioError: providerAudioError } = useTournamentTimer()
  const sharedTimer = activeTimer?.endsAt === endsAt ? activeTimer : null
  const remaining = getTimerRemainingSeconds(sharedTimer?.endsAt ?? endsAt, now || initialNow)
  const audioError = providerAudioError || (
    audioUnavailable ? 'Audio non disponibile: verifica le impostazioni del browser.' : ''
  )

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
