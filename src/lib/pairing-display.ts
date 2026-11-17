export type PairingMatch = {
  id: string
  tableNumber: number | null
  player1Id: string | null
  player2Id: string | null
  isBye: boolean
  result: string
}

type NamedPlayer = { id: string; firstName: string; lastName: string }

export type PairingDisplayRow = {
  key: string
  match: PairingMatch
  playerId: string | null
  opponentId: string | null
  winnerId: string | null
}

const collator = new Intl.Collator('it', { sensitivity: 'base' })

/** Project a match for display only: the original match and absolute winner never change. */
export function pairingDisplayRows(
  matches: readonly PairingMatch[],
  players: readonly NamedPlayer[],
  sort: 'table' | 'name',
  pendingOnly = false,
): PairingDisplayRow[] {
  const rows: PairingDisplayRow[] = []
  for (const match of matches) {
    if ((!match.player2Id && !match.isBye) || (pendingOnly && match.result !== 'PENDING')) continue
    const winnerId = match.result === 'P1_WIN' ? match.player1Id
      : match.result === 'P2_WIN' ? match.player2Id : null
    if (sort === 'table' || match.player1Id) {
      rows.push({ key: `${match.id}:${match.player1Id ?? 'empty'}`, match, playerId: match.player1Id, opponentId: match.player2Id, winnerId })
    }
    if (sort === 'name' && match.player2Id && !match.isBye) {
      rows.push({ key: `${match.id}:${match.player2Id}`, match, playerId: match.player2Id, opponentId: match.player1Id, winnerId })
    }
  }
  const byId = new Map(players.map(player => [player.id, player]))
  return rows.sort((a, b) => {
    if (sort === 'table') return (a.match.tableNumber ?? Infinity) - (b.match.tableNumber ?? Infinity) || a.match.id.localeCompare(b.match.id)
    const first = a.playerId ? byId.get(a.playerId) : undefined
    const second = b.playerId ? byId.get(b.playerId) : undefined
    return collator.compare(first?.lastName ?? '', second?.lastName ?? '')
      || collator.compare(first?.firstName ?? '', second?.firstName ?? '')
      || (a.playerId ?? '').localeCompare(b.playerId ?? '')
      || a.match.id.localeCompare(b.match.id)
  })
}
