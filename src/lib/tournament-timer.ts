export const MAX_TIMER_DURATION_MINUTES = 240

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
