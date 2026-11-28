export type TournamentMetadata = {
  location: string | null
  organizer: string | null
  referees: string | null
}

type MetadataField = keyof TournamentMetadata

type TournamentMetadataResult =
  | { ok: true; value: TournamentMetadata }
  | { ok: false; field: MetadataField }

const fieldLimits: Record<MetadataField, number> = {
  location: 120,
  organizer: 160,
  referees: 2000,
}

export function parseTournamentMetadata(input: {
  location: unknown
  organizer: unknown
  referees: unknown
}): TournamentMetadataResult {
  const value: TournamentMetadata = {
    location: null,
    organizer: null,
    referees: null,
  }

  for (const field of ['location', 'organizer'] as const) {
    const raw = input[field]
    if (typeof raw !== 'string' || raw.length > fieldLimits[field]) {
      return { ok: false, field }
    }

    value[field] = raw.trim() || null
  }

  const rawReferees = input.referees
  if (typeof rawReferees !== 'string' || rawReferees.length > fieldLimits.referees) {
    return { ok: false, field: 'referees' }
  }

  const referees = rawReferees
    .split(/\r?\n/)
    .map((name) => name.trim())
    .filter(Boolean)
    .join('\n')

  if (referees.length > fieldLimits.referees) {
    return { ok: false, field: 'referees' }
  }

  value.referees = referees || null
  return { ok: true, value }
}
