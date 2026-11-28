import { isLegacyTemporaryUdeId } from './ude-id'

export type PlayerIdentitySource = {
  firstName: string
  lastName: string
  udeId?: string | null
}

export function playerIdentityKey(player: PlayerIdentitySource) {
  return player.udeId
    ? `ude:${isLegacyTemporaryUdeId(player.udeId) ? player.udeId.toLowerCase() : player.udeId}`
    : `name:${player.lastName.toLowerCase()}|${player.firstName.toLowerCase()}`
}
