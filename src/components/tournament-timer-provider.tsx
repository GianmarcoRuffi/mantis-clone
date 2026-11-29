'use client'

import Link from 'next/link'
import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react'
import {
  formatTimerRemaining,
  getTimerRemainingSeconds,
  parseActiveTournamentTimer,
  type ActiveTournamentTimer,
} from '@/lib/tournament-timer'
import { playTimerAlarm } from '@/lib/timer-audio'

const TIMER_STORAGE_KEY = 'mantis.activeTournamentTimer.v1'

type TournamentTimerContextValue = {
  activeTimer: ActiveTournamentTimer | null
  now: number
  audioError: string
  startTimer(timer: Omit<ActiveTournamentTimer, 'alarmPlayed'>): void
  clearExpiredTimer(): void
  markAlarmPlayed(): void
}

const TournamentTimerContext = createContext<TournamentTimerContextValue | null>(null)

export function useTournamentTimer() {
  const context = useContext(TournamentTimerContext)
  if (!context) throw new Error('useTournamentTimer deve essere usato dentro TournamentTimerProvider.')
  return context
}

export function TournamentTimerProvider({ children }: { children: ReactNode }) {
  const [activeTimer, setActiveTimer] = useState<ActiveTournamentTimer | null>(null)
  const [now, setNow] = useState(() => Date.now())
  const [audioError, setAudioError] = useState('')

  useEffect(() => {
    const restored = parseActiveTournamentTimer(window.sessionStorage.getItem(TIMER_STORAGE_KEY))
    if (restored) setActiveTimer(restored)
  }, [])

  useEffect(() => {
    const interval = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(interval)
  }, [])

  useEffect(() => {
    if (!activeTimer) return
    window.sessionStorage.setItem(TIMER_STORAGE_KEY, JSON.stringify(activeTimer))
  }, [activeTimer])

  useEffect(() => {
    if (!activeTimer || activeTimer.alarmPlayed || getTimerRemainingSeconds(activeTimer.endsAt, now) !== 0) return
    setActiveTimer(current => current ? { ...current, alarmPlayed: true } : current)
    void playTimerAlarm().catch(() => {
      setAudioError('Avviso sonoro bloccato. Verifica le impostazioni audio del browser.')
    })
  }, [activeTimer, now])

  function startTimer(timer: Omit<ActiveTournamentTimer, 'alarmPlayed'>) {
    setNow(Date.now())
    setAudioError('')
    setActiveTimer({ ...timer, alarmPlayed: timer.endsAt <= Date.now() })
  }

  function clearExpiredTimer() {
    setActiveTimer(current => current && getTimerRemainingSeconds(current.endsAt, now) === 0 ? null : current)
  }

  function markAlarmPlayed() {
    setActiveTimer(current => current ? { ...current, alarmPlayed: true } : current)
  }

  const remaining = activeTimer ? getTimerRemainingSeconds(activeTimer.endsAt, now) : null
  const indicator = activeTimer
    ? (
      <aside
        role="status"
        className="fixed bottom-4 right-4 z-50 rounded-lg border border-mantis-700 bg-white px-3 py-2 text-sm shadow-lg"
      >
        <Link
          className="flex items-center gap-2 text-mantis-800 hover:underline"
          href={`/timer?tournamentId=${encodeURIComponent(activeTimer.tournamentId)}&endsAt=${activeTimer.endsAt}`}
        >
          <span>Timer torneo:</span>
          <strong className="font-mono tabular-nums">
            {remaining === 0
              ? 'Tempo scaduto'
              : remaining !== null
                ? formatTimerRemaining(remaining)
                : '00:00'}
          </strong>
        </Link>
        {audioError && <p role="alert" className="mt-1 max-w-64 text-xs text-red-700">{audioError}</p>}
      </aside>
    )
    : null

  return (
    <TournamentTimerContext.Provider
      value={{ activeTimer, now, audioError, startTimer, clearExpiredTimer, markAlarmPlayed }}
    >
      {children}
      {indicator}
    </TournamentTimerContext.Provider>
  )
}
