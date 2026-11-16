export function automaticRounds(players: number) {
  if (players <= 2) return 1
  if (players === 3) return 2
  return Math.min(11, Math.max(3, Math.ceil(Math.log2(players))))
}
export const quarterfinalSeeds = [[1, 8], [2, 7], [3, 6], [4, 5]] as const
export function nextPlayoffPairs(winners: string[], stage: number) {
  return stage === 1 ? [[winners[0], winners[3]], [winners[1], winners[2]]] : [[winners[0], winners[1]]]
}
