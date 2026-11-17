// Individual Swiss: PlayerList.PairingSort / DoStdPairing / PairRecurse.
// See docs/LEGACY-DECOMPILATION.md for provenance and the scoped safety correction.
export interface PairingPlayer {
  playerId: string
  matchPoints: number
  history: string[]
  firstName?: string
  lastName?: string
  dropped?: boolean
}

export type Pairing = { player1Id: string; player2Id: string | null; isBye: boolean }
type Player = PairingPlayer & { paired: boolean; locked: boolean }
type Match = { p1: Player; p2: Player | null }

export function generatePairingPlan(
  _roundNumber: number,
  standings: PairingPlayer[],
  random: () => number = Math.random,
) {
  if (new Set(standings.map(p => p.playerId)).size !== standings.length ||
      standings.some(p => !Number.isSafeInteger(p.matchPoints) || p.matchPoints < 0 || p.playerId === 'BYE')) {
    throw new Error('Giocatori o punti non validi per gli abbinamenti.')
  }
  const choose = <T,>(items: T[]): T => {
    const value = random()
    if (value < 0 || value >= 1 || !Number.isFinite(value)) throw new Error('Sorteggio non valido.')
    return items[Math.floor(value * items.length)]
  }
  // Repeated extraction, as in PairingSort (including singleton groups).
  const shuffled: Player[] = []
  for (const points of Array.from(new Set(standings.map(p => p.matchPoints))).sort((a, b) => b - a)) {
    const group = standings.filter(p => p.matchPoints === points)
    while (group.length) {
      const picked = choose(group)
      group.splice(group.indexOf(picked), 1)
      shuffled.push({ ...picked, paired: false, locked: false })
    }
  }
  const players = shuffled.filter(p => !p.dropped)
  let matches: Match[] = []
  const hasPlayed = (p: Player, id: string) => p.history.includes(id)
  const clear = () => { for (const p of players) { p.paired = false; p.locked = false } }
  const add = (p1: Player, p2: Player | null) => {
    // AddMatchupSorted orders the two names when inserting a new table.
    if (p2 && p1.lastName !== undefined && p2.lastName !== undefined &&
        (p1.lastName.localeCompare(p2.lastName, 'it') || (p1.firstName ?? '').localeCompare(p2.firstName ?? '', 'it') || p1.playerId.localeCompare(p2.playerId, 'it')) > 0) {
      [p1, p2] = [p2, p1]
    }
    const match = { p1, p2 }
    matches.push(match)
    return match
  }
  const simplePair = (player: Player, points: number, dig: boolean): Player | null => {
    for (; points >= 0; points--) {
      const group = players.filter(p => p !== player && !p.paired && p.matchPoints === points)
      const candidates = group.filter(p => !hasPlayed(player, p.playerId))
      if (candidates.length) {
        const opponent = choose(candidates)
        player.paired = opponent.paired = true
        return opponent
      }
      if (!dig && group.length) return null
    }
    return null
  }
  const swap = (player: Player): Player | null => {
    const candidates: Array<{ out: Player; match: Match }> = []
    for (const match of matches) {
      if (!match.p2) continue
      for (const [out, other] of [[match.p1, match.p2], [match.p2, match.p1]]) {
        if (!out.locked && out.matchPoints === player.matchPoints && !hasPlayed(player, other.playerId)) {
          candidates.push({ out, match })
        }
      }
    }
    if (!candidates.length) return null
    const { out, match } = choose(candidates)
    out.paired = false
    player.paired = player.locked = true
    if (match.p1 === out) match.p1 = player
    else match.p2 = player
    return out
  }
  const standard = () => {
    let remaining = players.length
    for (const player of players) {
      if (player.paired) continue
      if (remaining === 1) {
        let byePlayer = player
        while (hasPlayed(byePlayer, 'BYE')) {
          const displaced = swap(byePlayer)
          if (!displaced) break
          byePlayer = displaced
        }
        add(byePlayer, null)
        return true
      }
      const opponent = simplePair(player, player.matchPoints, false)
      if (opponent) { add(player, opponent); remaining -= 2; continue }
      let current: Player | null = player
      while (current) {
        const previous: Player = current
        current = swap(previous)
        if (current) {
          const opponent = simplePair(current, current.matchPoints, false)
          if (opponent) { add(current, opponent); remaining -= 2; current = null }
        } else {
          const opponent = simplePair(previous, previous.matchPoints - 1, true)
          if (!opponent) return false
          add(previous, opponent)
          remaining -= 2
        }
      }
    }
    return true
  }
  // Exhaust the non-repeating combinations before permitting forced repairs.
  const recurse = (remaining: number, force: boolean): boolean => {
    if (!remaining) return true
    const first = players.find(p => !p.paired)
    if (!first) return false
    first.paired = true
    if (remaining === 1) {
      if (force || !hasPlayed(first, 'BYE')) { add(first, null); return true }
      // Original leaves this flag set on failure; undo it so no player disappears.
      first.paired = false
      return false
    }
    for (const other of players) {
      if (other.paired || hasPlayed(first, other.playerId)) continue
      const match = add(first, other)
      other.paired = true
      if (recurse(remaining - 2, force)) return true
      matches.splice(matches.indexOf(match), 1)
      other.paired = false
    }
    if (force) {
      const other = players.find(p => !p.paired)
      if (other) {
        add(first, other)
        other.paired = true
        return recurse(remaining - 2, true)
      }
    }
    first.paired = false
    return false
  }
  let method: 'standard' | 'recursive' | 'forced' = 'standard'
  if (!standard()) {
    clear(); matches = []; method = 'recursive'
    if (!recurse(players.length, false)) {
      clear(); matches = []; method = 'forced'
      if (!recurse(players.length, true)) throw new Error('Impossibile completare gli abbinamenti.')
    }
  }
  const pairings: Pairing[] = matches.map(m => ({ player1Id: m.p1.playerId, player2Id: m.p2?.playerId ?? null, isBye: !m.p2 }))
  const ids = pairings.flatMap(p => p.player2Id ? [p.player1Id, p.player2Id] : [p.player1Id])
  if (ids.length !== players.length || new Set(ids).size !== players.length) {
    throw new Error('Abbinamenti incompleti o duplicati: turno non creato.')
  }
  return {
    pairings,
    method,
    requiresRepair: matches.some(m => hasPlayed(m.p1, m.p2?.playerId ?? 'BYE')),
  }
}

export function generatePairings(roundNumber: number, standings: PairingPlayer[], random?: () => number) {
  return generatePairingPlan(roundNumber, standings, random).pairings
}
