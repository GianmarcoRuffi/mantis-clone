'use client'

import { useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { isValidTimerDuration, MAX_TIMER_DURATION_MINUTES } from '@/lib/tournament-timer'
import { prepareTimerAudio } from '@/lib/timer-audio'
import { useTournamentTimer } from '@/components/tournament-timer-provider'
import { useDialog } from '@/components/dialog-provider'

export function TournamentTimerLauncher({
  tournamentId,
  tournamentName,
}: {
  tournamentId: string
  tournamentName: string
}) {
  const router = useRouter()
  const { activeTimer, startTimer: startSharedTimer } = useTournamentTimer()
  const { confirm } = useDialog()
  const [duration, setDuration] = useState('50')
  const [error, setError] = useState('')

  async function startTimer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const minutes = Number(duration)
    if (!isValidTimerDuration(minutes)) {
      setError(`Inserisci una durata intera tra 1 e ${MAX_TIMER_DURATION_MINUTES} minuti.`)
      return
    }

    let audioUnavailable = false
    try {
      await prepareTimerAudio()
    } catch {
      audioUnavailable = true
    }

    if (activeTimer && activeTimer.endsAt > Date.now()) {
      const confirmed = await confirm({
        title: 'Sostituire il timer?',
        message: `Il timer di "${activeTimer.tournamentName}" è ancora attivo. Vuoi sostituirlo?`,
        confirmLabel: 'Sostituisci',
        cancelLabel: 'Annulla',
      })
      if (!confirmed) return
    }

    const endsAt = Date.now() + minutes * 60_000
    startSharedTimer({ tournamentId, tournamentName, endsAt })
    const query = new URLSearchParams({
      tournamentId,
      endsAt: String(endsAt),
    })
    if (audioUnavailable) query.set('audioUnavailable', '1')
    router.push(`/timer?${query.toString()}`)
  }

  return (
    <form
      onSubmit={startTimer}
      aria-label="Timer torneo"
      className="flex flex-wrap items-end gap-2 rounded border bg-white p-2"
    >
      <label className="text-sm">
        Durata (minuti)
        <input
          aria-label="Durata timer minuti"
          type="number"
          min="1"
          max={MAX_TIMER_DURATION_MINUTES}
          step="1"
          required
          value={duration}
          onChange={(event) => {
            setDuration(event.target.value)
            setError('')
          }}
          className="ml-2 w-20 rounded border px-2 py-1"
        />
      </label>
      <button
        type="submit"
        className="rounded bg-mantis-700 px-3 py-1.5 text-sm font-medium text-white hover:bg-mantis-800"
      >
        Play timer
      </button>
      {error && <p role="alert" className="w-full text-sm text-red-700">{error}</p>}
    </form>
  )
}
