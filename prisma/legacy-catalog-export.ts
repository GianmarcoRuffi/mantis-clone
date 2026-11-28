import { realpath, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'

import type { CatalogTournament, CatalogV1 } from '../src/lib/catalog-format'
import { CATALOG_FILE_MAX_BYTES, parseCatalog } from '../src/lib/catalog-format'
import {
  exportMdbTable,
  loadPlayersFromMdb,
  type ImportedPlayer,
  type MdbTableExport,
} from './mantis-player-import'

export type LegacyTournamentRow = {
  [column: string]: string | undefined
  TournamentID?: string
  TournamentName?: string
  TournamentDate?: string
  TournamentTypeID?: string
  Format?: string
  Game?: string
  ActiveRound?: string
  Location?: string
}

type DefaultedFields = {
  format: number
  game: number
  roundCount: number
}

type LegacyCatalogMapping = {
  catalog: CatalogV1
  defaulted: DefaultedFields
}

export type LegacyCatalogReader = {
  loadPlayersFromMdb(sourcePath: string): Promise<ImportedPlayer[]>
  exportMdbTable(sourcePath: string, tableName: string): Promise<MdbTableExport>
}

function requiredField(row: LegacyTournamentRow, field: string, index: number) {
  const value = row[field]?.trim()
  if (!value) throw new Error(`Torneo legacy alla riga ${index + 1}: campo ${field} mancante.`)
  return value
}

function legacyDate(value: string, index: number) {
  const match = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(value)
  if (!match) throw new Error(`Data legacy non supportata alla riga ${index + 1}.`)

  const [, month, day, year] = match
  return `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`
}

function tournamentType(value: string, index: number): CatalogTournament['type'] {
  if (value === '1') return 'SWISS'
  if (value === '2' || value === '3') return 'SINGLE_ELIM'
  throw new Error(`Tipo torneo legacy non supportato alla riga ${index + 1}: ${value}.`)
}

function tournamentFormat(value: string, index: number, defaulted: DefaultedFields) {
  if (value === '0') {
    defaulted.format += 1
    return 'CONSTRUCTED' as const
  }
  if (value === '1') return 'CONSTRUCTED' as const
  if (value === '2') return 'SEALED' as const
  throw new Error(`Formato torneo legacy non supportato alla riga ${index + 1}: ${value}.`)
}

function gameId(value: string | undefined, index: number, defaulted: DefaultedFields) {
  const game = value?.trim().toUpperCase()
  if (!game) {
    defaulted.game += 1
    return 1
  }
  if (game === 'YU') return 1
  if (game === 'VS') return 2
  throw new Error(`Gioco legacy non supportato alla riga ${index + 1}: ${game}.`)
}

function roundCount(value: string | undefined, index: number, defaulted: DefaultedFields) {
  const activeRound = value?.trim()
  if (!activeRound || activeRound === '0') {
    defaulted.roundCount += 1
    return 4
  }

  if (!/^[1-9]\d*$/.test(activeRound)) {
    throw new Error(`Numero di turni legacy non valido alla riga ${index + 1}.`)
  }
  return Number(activeRound)
}

function compareText(left: string, right: string) {
  return left < right ? -1 : left > right ? 1 : 0
}

function mapLegacyCatalogRows(
  players: ImportedPlayer[],
  rows: LegacyTournamentRow[],
): LegacyCatalogMapping {
  const defaulted: DefaultedFields = { format: 0, game: 0, roundCount: 0 }
  const sourceIds = new Set<string>()
  const tournaments = rows.map((row, index): CatalogTournament => {
    const sourceId = requiredField(row, 'TournamentID', index)
    if (sourceIds.has(sourceId)) throw new Error(`TournamentID duplicato: ${sourceId}.`)
    sourceIds.add(sourceId)

    const format = row.Format?.trim() || '0'
    const tournament: CatalogTournament = {
      sourceId,
      name: requiredField(row, 'TournamentName', index),
      date: legacyDate(requiredField(row, 'TournamentDate', index), index),
      type: tournamentType(requiredField(row, 'TournamentTypeID', index), index),
      format: tournamentFormat(format, index, defaulted),
      gameId: gameId(row.Game, index, defaulted),
      roundCount: roundCount(row.ActiveRound, index, defaulted),
    }
    const location = row.Location?.trim()
    if (location) tournament.location = location
    return tournament
  })

  const catalogPlayers = players.map(player => ({
    firstName: player.firstName.trim(),
    lastName: player.lastName.trim(),
    ...(player.udeId?.trim() ? { udeId: player.udeId.trim() } : {}),
  }))
  catalogPlayers.sort((left, right) =>
    compareText(left.lastName, right.lastName)
    || compareText(left.firstName, right.firstName)
    || compareText(left.udeId ?? '', right.udeId ?? ''),
  )
  tournaments.sort((left, right) =>
    compareText(left.date, right.date)
    || compareText(left.name, right.name)
    || compareText(left.sourceId, right.sourceId),
  )

  return {
    catalog: parseCatalog({ version: 1, players: catalogPlayers, tournaments }),
    defaulted,
  }
}

export function mapLegacyCatalog(
  players: ImportedPlayer[],
  rows: LegacyTournamentRow[],
): CatalogV1 {
  return mapLegacyCatalogRows(players, rows).catalog
}

function serializeCatalog(catalog: CatalogV1) {
  const serialized = `${JSON.stringify(catalog, null, 2)}\n`
  if (Buffer.byteLength(serialized, 'utf8') > CATALOG_FILE_MAX_BYTES) {
    throw new Error('Il catalogo legacy supera il limite di 5 MiB.')
  }
  return serialized
}

export function serializeLegacyCatalog(
  players: ImportedPlayer[],
  rows: LegacyTournamentRow[],
) {
  const catalog = mapLegacyCatalogRows(players, rows).catalog
  return serializeCatalog(catalog)
}

function errorCode(error: unknown) {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    return typeof error.code === 'string' ? error.code : undefined
  }
  return undefined
}

async function ensureOutputIsNotSource(sourcePath: string, outputPath: string) {
  const source = await realpath(sourcePath)
  const sourceInfo = await stat(source)
  const output = path.resolve(outputPath)
  let destination: string

  try {
    destination = await realpath(output)
  } catch (error) {
    if (errorCode(error) !== 'ENOENT') throw error
    destination = path.resolve(await realpath(path.dirname(output)), path.basename(output))
  }

  if (destination === source) {
    throw new Error('Il percorso di output non può sovrascrivere il database MDB.')
  }

  try {
    const destinationInfo = await stat(destination)
    if (sourceInfo.dev === destinationInfo.dev && sourceInfo.ino === destinationInfo.ino) {
      throw new Error('Il percorso di output non può sovrascrivere il database MDB.')
    }
  } catch (error) {
    if (errorCode(error) !== 'ENOENT') throw error
  }
}

function warnForDefaults(defaulted: DefaultedFields) {
  const details = [
    defaulted.format ? `${defaulted.format} formato/i` : '',
    defaulted.game ? `${defaulted.game} gioco/i` : '',
    defaulted.roundCount ? `${defaulted.roundCount} conteggio/i turni` : '',
  ].filter(Boolean)

  if (details.length) {
    console.warn(`Metadati legacy mancanti: applicati i valori predefiniti Mantis per ${details.join(', ')}.`)
  }
}

export async function exportLegacyCatalog(
  sourcePath: string,
  outputPath: string,
  reader: LegacyCatalogReader = { loadPlayersFromMdb, exportMdbTable },
): Promise<void> {
  const [players, exportedTournaments] = await Promise.all([
    reader.loadPlayersFromMdb(sourcePath),
    reader.exportMdbTable(sourcePath, 'Tournament'),
  ])
  const requiredColumns = [
    'TournamentID',
    'TournamentName',
    'TournamentDate',
    'TournamentTypeID',
    'Format',
    'Game',
    'ActiveRound',
    'Location',
  ]
  if (!requiredColumns.every(column => exportedTournaments.headers.includes(column))) {
    throw new Error('Colonne mancanti nell’export MDB dei tornei.')
  }

  const mapping = mapLegacyCatalogRows(players, exportedTournaments.rows)
  const serialized = serializeCatalog(mapping.catalog)

  await ensureOutputIsNotSource(sourcePath, outputPath)
  await writeFile(outputPath, serialized, 'utf8')
  warnForDefaults(mapping.defaulted)
}
