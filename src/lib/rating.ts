export const tiers = {
  Local: 10,
  Regional: 20,
  'City Championship': 20,
  KoDB: 20,
  Finale: 30,
} as const

export function transfer(a: number, b: number, score: number, k: number) {
  const expected = 1 / (1 + 10 ** ((b - a) / 1500))
  const change = k * (score - expected)
  if (score === 0.5) return Math.sign(change) * Math.round(Math.abs(change))
  return (
    (score === 1 ? 1 : -1) *
    Math.min(k - 1, Math.max(1, Math.round(Math.abs(change))))
  )
}

export function ratingMatches(
  swiss: ReadonlyArray<{
    roundNumber: number
    tableNumber: number | null
    player1Id: string | null
    player2Id: string | null
    isBye: boolean
    result: string
  }>,
  playoffs: ReadonlyArray<{
    tableNumber: number
    player1Id: string
    player2Id: string
    winnerId: string | null
  }>,
) {
  const matches = []
  for (const m of swiss) {
    if (m.result === 'PENDING')
      throw Error(
        'Risultato mancante al turno ' +
          m.roundNumber +
          ', tavolo ' +
          m.tableNumber,
      )
    if (m.isBye || !m.player2Id) continue
    const score = (
      { P1_WIN: 1, P2_WIN: 0, DRAW: 0.5 } as Record<string, number>
    )[m.result]
    if (!m.player1Id || score === undefined)
      throw Error('Risultato non valido al turno ' + m.roundNumber)
    matches.push([m.player1Id, m.player2Id, score])
  }
  for (const m of playoffs) {
    if (!m.winnerId || ![m.player1Id, m.player2Id].includes(m.winnerId))
      throw Error('Playoff incompleto al tavolo ' + m.tableNumber)
    matches.push([m.player1Id, m.player2Id, Number(m.winnerId === m.player1Id)])
  }
  return matches
}
