export type ManualPairingDraft = {
  id?: string
  tableNumber: number | null
  player1Id: string
  player2Id: string | null
  isBye: boolean
}

type PairingBaselineMatch = {
  id: string
  roundNumber: number
  tableNumber: number | null
  player1Id: string | null
  player2Id: string | null
  isBye: boolean
  isManual: boolean
  result: string
  gamesWon1: number
  gamesWon2: number
}

type PairingBaselineState = {
  progress: string
  currentRound: number
  enrollments: Array<{ playerId: string; dropped: boolean; droppedRound?: number | null }>
}

// Canonical serialization avoids stale drafts overwriting results or drop changes.
export function manualPairingFingerprint(matches: PairingBaselineMatch[], state?: PairingBaselineState) {
  return JSON.stringify({
    state: state ? {
      progress: state.progress,
      currentRound: state.currentRound,
      enrollments: [...state.enrollments].sort((a, b) => a.playerId.localeCompare(b.playerId)).map(e =>
        [e.playerId, e.dropped, e.droppedRound ?? null]),
    } : null,
    matches: [...matches].sort((a, b) => a.id.localeCompare(b.id)).map(m => [
      m.id, m.roundNumber, m.tableNumber, m.player1Id, m.player2Id,
      m.isBye, m.isManual, m.result, m.gamesWon1, m.gamesWon2,
    ]),
  })
}

export function parseManualPairingDraft(value: string): ManualPairingDraft[] | null {
  let parsed: unknown
  try { parsed = JSON.parse(value) } catch { return null }
  if (!Array.isArray(parsed)) return null
  if (!parsed.every(row => row && typeof row === 'object' &&
    (row.id === undefined || (typeof row.id === 'string' && row.id.length > 0)) &&
    (row.tableNumber === null || (Number.isSafeInteger(row.tableNumber) && row.tableNumber > 0)) &&
    typeof row.player1Id === 'string' && row.player1Id.length > 0 &&
    (row.player2Id === null || (typeof row.player2Id === 'string' && row.player2Id.length > 0)) &&
    typeof row.isBye === 'boolean' && !(row.isBye && row.player2Id !== null)
  )) return null
  return parsed
}

export function isValidManualPairingDraft(draft: ManualPairingDraft[], matches: PairingBaselineMatch[]) {
  const expectedPlayers = matches.flatMap(m => [m.player1Id, m.player2Id]).filter((id): id is string => Boolean(id))
  const draftPlayers = draft.flatMap(m => m.player2Id ? [m.player1Id, m.player2Id] : [m.player1Id])
  if (draftPlayers.length !== expectedPlayers.length || new Set(draftPlayers).size !== draftPlayers.length ||
      draftPlayers.some(id => !expectedPlayers.includes(id))) return false

  const ids = draft.flatMap(m => m.id ? [m.id] : [])
  if (new Set(ids).size !== ids.length) return false
  const tables = draft.flatMap(m => m.tableNumber === null ? [] : [m.tableNumber])
  if (new Set(tables).size !== tables.length) return false

  return draft.every(row => {
    if (!row.id) return true
    const original = matches.find(m => m.id === row.id)
    return original && original.player1Id === row.player1Id && original.player2Id === row.player2Id &&
      original.isBye === row.isBye && original.tableNumber === row.tableNumber
  })
}
