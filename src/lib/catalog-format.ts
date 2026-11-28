import { GAMES, TOURN_FORMAT, TOURN_TYPE } from './constants'

export const CATALOG_FILE_MAX_BYTES = 5 * 1024 * 1024

export type CatalogPlayer = {
  firstName: string
  lastName: string
  udeId?: string | null
}

export type CatalogTournament = {
  sourceId: string
  name: string
  date: string
  type: typeof TOURN_TYPE[keyof typeof TOURN_TYPE]
  format: typeof TOURN_FORMAT[keyof typeof TOURN_FORMAT]
  gameId: number
  roundCount: number
  location?: string | null
}

export type CatalogV1 = {
  version: 1
  players: CatalogPlayer[]
  tournaments: CatalogTournament[]
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function record(value: unknown, name: string) {
  if (!isRecord(value)) throw new Error(`${name} deve essere un oggetto.`)
  return value
}

function allowKeys(value: Record<string, unknown>, keys: readonly string[], name: string) {
  if (Object.keys(value).some(key => !keys.includes(key))) {
    throw new Error(`${name} contiene campi non consentiti.`)
  }
}

function requiredText(value: unknown, name: string) {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new Error(`${name} deve essere una stringa non vuota.`)
  }
  return value.trim()
}

function optionalText(value: unknown, name: string) {
  if (value === undefined || value === null) return value
  return requiredText(value, name)
}

function isoDate(value: unknown) {
  const date = requiredText(value, 'date')
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw new Error('date deve usare il formato YYYY-MM-DD.')
  }
  const parsed = new Date(`${date}T00:00:00.000Z`)
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) {
    throw new Error('date non è una data di calendario valida.')
  }
  return date
}

export function parseCatalog(input: unknown): CatalogV1 {
  const root = record(input, 'catalog')
  allowKeys(root, ['version', 'players', 'tournaments'], 'catalog')
  if (root.version !== 1) throw new Error('Versione catalogo non supportata.')
  if (!Array.isArray(root.players) || !Array.isArray(root.tournaments)) {
    throw new Error('players e tournaments devono essere array.')
  }

  const players = root.players.map((value, index): CatalogPlayer => {
    const player = record(value, `players[${index}]`)
    allowKeys(player, ['firstName', 'lastName', 'udeId'], `players[${index}]`)
    const parsed: CatalogPlayer = {
      firstName: requiredText(player.firstName, `players[${index}].firstName`),
      lastName: requiredText(player.lastName, `players[${index}].lastName`),
    }
    if (player.udeId !== undefined) {
      parsed.udeId = optionalText(player.udeId, `players[${index}].udeId`)
    }
    return parsed
  })

  const sourceIds = new Set<string>()
  const tournamentTypes = new Set<string>(Object.values(TOURN_TYPE))
  const tournamentFormats = new Set<string>(Object.values(TOURN_FORMAT))
  const gameIds = new Set(GAMES.map(game => game.id))
  const tournaments = root.tournaments.map((value, index): CatalogTournament => {
    const tournament = record(value, `tournaments[${index}]`)
    allowKeys(
      tournament,
      ['sourceId', 'name', 'date', 'type', 'format', 'gameId', 'roundCount', 'location'],
      `tournaments[${index}]`,
    )
    const sourceId = requiredText(tournament.sourceId, `tournaments[${index}].sourceId`)
    if (sourceIds.has(sourceId)) throw new Error(`sourceId duplicato: ${sourceId}.`)
    sourceIds.add(sourceId)

    const type = requiredText(tournament.type, `tournaments[${index}].type`)
    if (!tournamentTypes.has(type)) throw new Error(`type non supportato: ${type}.`)
    const format = requiredText(tournament.format, `tournaments[${index}].format`)
    if (!tournamentFormats.has(format)) throw new Error(`format non supportato: ${format}.`)
    const gameId = tournament.gameId
    if (typeof gameId !== 'number' || !Number.isSafeInteger(gameId) || !gameIds.has(gameId)) {
      throw new Error(`tournaments[${index}].gameId non supportato.`)
    }
    const roundCount = tournament.roundCount
    if (typeof roundCount !== 'number' || !Number.isSafeInteger(roundCount) || roundCount < 1) {
      throw new Error(`tournaments[${index}].roundCount deve essere un intero positivo.`)
    }

    const parsed: CatalogTournament = {
      sourceId,
      name: requiredText(tournament.name, `tournaments[${index}].name`),
      date: isoDate(tournament.date),
      type,
      format,
      gameId,
      roundCount,
    }
    if (tournament.location !== undefined) {
      parsed.location = optionalText(tournament.location, `tournaments[${index}].location`)
    }
    return parsed
  })

  return { version: 1, players, tournaments }
}
