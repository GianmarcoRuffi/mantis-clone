import { isCircuitUdeId, isOfficialUdeId } from './ude-id'

export type PlayerProfileData = {
  isLocal: boolean
  address: string | null
  city: string | null
  state: string | null
  postalCode: string | null
  country: string | null
  dateOfBirth: Date | null
  gender: 'M' | 'F' | null
  primaryPhone: string | null
  secondaryPhone: string | null
  primaryEmail: string | null
  secondaryEmail: string | null
}

export type PlayerProfileParseResult =
  | { ok: true; data: PlayerProfileData }
  | { ok: false }

function optionalText(formData: FormData, key: string) {
  const value = formData.get(key)
  if (typeof value !== 'string') return null
  return value.trim() || null
}

function parseDate(value: string | null): Date | null | false {
  if (!value) return null
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (!match) return false

  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const date = new Date(Date.UTC(year, month - 1, day))
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return false
  }
  return date
}

export function parsePlayerProfile(formData: FormData): PlayerProfileParseResult {
  const dateOfBirth = parseDate(optionalText(formData, 'dateOfBirth'))
  const genderValue = optionalText(formData, 'gender')
  if (dateOfBirth === false || (genderValue && genderValue !== 'M' && genderValue !== 'F')) {
    return { ok: false }
  }

  return {
    ok: true,
    data: {
      isLocal: formData.get('isLocal') === 'true',
      address: optionalText(formData, 'address'),
      city: optionalText(formData, 'city'),
      state: optionalText(formData, 'state'),
      postalCode: optionalText(formData, 'postalCode'),
      country: optionalText(formData, 'country'),
      dateOfBirth,
      gender: genderValue as 'M' | 'F' | null,
      primaryPhone: optionalText(formData, 'primaryPhone'),
      secondaryPhone: optionalText(formData, 'secondaryPhone'),
      primaryEmail: optionalText(formData, 'primaryEmail'),
      secondaryEmail: optionalText(formData, 'secondaryEmail'),
    },
  }
}
export function toRatingPlayerPayload(player: {
  id: string
  firstName: string
  lastName: string
  udeId: string | null
}) {
  // Keep an explicit allowlist so local profile fields cannot enter the rating payload.
  return {
    local: player.id,
    name: `${player.lastName} ${player.firstName}`,
    official: isOfficialUdeId(player.udeId || '') ? player.udeId : null,
    link: '',
    ...(isCircuitUdeId(player.udeId) ? { temporary: player.udeId.toUpperCase() } : {}),
  }
}
