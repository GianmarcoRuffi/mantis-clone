export const MAX_TIMER_DURATION_MINUTES = 240

export type ActiveTournamentTimer = {
  tournamentId: string
  tournamentName: string
  endsAt: number
  alarmPlayed: boolean
}

export function parseActiveTournamentTimer(value: string | null): ActiveTournamentTimer | null {
  if (!value) return null
  try {
    const parsed: unknown = JSON.parse(value)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null
    const record = parsed as Record<string, unknown>
    const keys = Object.keys(record).sort()
    if (keys.join(',') !== 'alarmPlayed,endsAt,tournamentId,tournamentName') return null
    if (typeof record.tournamentId !== 'string' || !record.tournamentId.trim()) return null
    if (typeof record.tournamentName !== 'string' || !record.tournamentName.trim()) return null
    if (!Number.isSafeInteger(record.endsAt) || (record.endsAt as number) <= 0) return null
    if (typeof record.alarmPlayed !== 'boolean') return null
    return {
      tournamentId: record.tournamentId,
      tournamentName: record.tournamentName,
      endsAt: record.endsAt as number,
      alarmPlayed: record.alarmPlayed,
    }
  } catch {
    return null
  }
}

export function isValidTimerDuration(minutes: number) {
  return Number.isInteger(minutes) && minutes >= 1 && minutes <= MAX_TIMER_DURATION_MINUTES
}

export function getTimerRemainingSeconds(endsAt: number, now: number) {
  return Math.max(0, Math.ceil((endsAt - now) / 1000))
}

export function formatTimerRemaining(seconds: number) {
  const total = Number.isFinite(seconds) ? Math.max(0, Math.floor(seconds)) : 0
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const remainingSeconds = total % 60
  const pad = (value: number) => String(value).padStart(2, '0')

  return hours > 0
    ? `${pad(hours)}:${pad(minutes)}:${pad(remainingSeconds)}`
    : `${pad(minutes)}:${pad(remainingSeconds)}`
}
