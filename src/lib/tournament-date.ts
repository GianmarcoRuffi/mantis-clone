// The database keeps a DateTime for compatibility. Tournament days use UTC midnight.
export function tournamentDate(day: string) {
  const date = new Date(day + 'T00:00:00.000Z')
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !Number.isFinite(date.getTime()) ||
      date.toISOString().slice(0, 10) !== day) throw Error('Data di gioco non valida.')
  return date
}

export function todayInItaly() {
  return new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Europe/Rome', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(new Date())
}
