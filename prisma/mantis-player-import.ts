import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { promisify } from 'node:util'

import type { PrismaClient } from '@prisma/client'

import { playerIdentityKey } from '../src/lib/player-identity'
import { isLegacyTemporaryUdeId, isTemporaryUdeId } from '../src/lib/ude-id'

const execFileAsync = promisify(execFile)

export type ImportedPlayer = {
  firstName: string
  lastName: string
  udeId: string | null
}

export type MdbTableExport = {
  headers: string[]
  rows: Record<string, string>[]
}

function decodeEscapedValue(value: string) {
  return value
    .replace(/\\t/g, '\t')
    .replace(/\\r/g, '\r')
    .replace(/\\n/g, '\n')
    .replace(/\\\\/g, '\\')
}

function resolveMdbExportBinary(repoRoot: string) {
  const localBinary = path.resolve(
    repoRoot,
    '../mantis-old/.mdbtools-local/extracted/usr/bin/mdb-export'
  )
  return existsSync(localBinary) ? localBinary : 'mdb-export'
}

function resolveLibraryPath(repoRoot: string) {
  const libraryPaths = [
    path.resolve(repoRoot, '../mantis-old/.mdbtools-local/extracted/usr/lib/x86_64-linux-gnu'),
    path.resolve(repoRoot, '../mantis-old/.mdbtools-local/extracted/lib/x86_64-linux-gnu'),
  ].filter((candidate) => existsSync(candidate))

  if (libraryPaths.length === 0) {
    return process.env.LD_LIBRARY_PATH
  }

  return [...libraryPaths, process.env.LD_LIBRARY_PATH]
    .filter(Boolean)
    .join(':')
}

export function resolveDefaultMdbPath(repoRoot = process.cwd()) {
  const configuredPath = process.env.MANTIS_MDB_PATH
  return path.resolve(repoRoot, configuredPath || '../mantis-old/Mantis/Mantis.mdb')
}

export async function exportMdbTable(
  mdbPath: string,
  tableName: string,
  repoRoot = process.cwd(),
): Promise<MdbTableExport> {
  const mdbExportBinary = resolveMdbExportBinary(repoRoot)
  const ldLibraryPath = resolveLibraryPath(repoRoot)

  const { stdout } = await execFileAsync(
    mdbExportBinary,
    ['-d', '\t', '-Q', '-e', mdbPath, tableName],
    {
      env: {
        ...process.env,
        ...(ldLibraryPath ? { LD_LIBRARY_PATH: ldLibraryPath } : {}),
      },
      maxBuffer: 20 * 1024 * 1024,
    }
  )

  const [headerLine, ...lines] = stdout
    .split(/\r?\n/)
    .map((line) => line.trimEnd())
    .filter(Boolean)

  if (!headerLine) throw new Error("Export MDB privo di intestazione.")

  const headers = headerLine.split('\t')
  const rows = lines.map((line) => {
    const columns = line.split('\t').map(decodeEscapedValue)
    const row: Record<string, string> = {}

    headers.forEach((header, index) => {
      row[header] = columns[index] ?? ''
    })

    return row
  })

  return { headers, rows }
}

export async function loadPlayersFromMdb(mdbPath: string, repoRoot = process.cwd()) {
  const exportedPlayers = await exportMdbTable(mdbPath, 'Player', repoRoot)
  if (!['PlayerID', 'NameFirst', 'NameLast'].every(column => exportedPlayers.headers.includes(column))) {
    throw new Error('Colonne mancanti nell’export MDB.')
  }

  const normalizedPlayers = exportedPlayers.rows
    .map((player) => ({
      udeId: player.PlayerID?.trim() || null,
      firstName: player.NameFirst?.trim() || '',
      lastName: player.NameLast?.trim() || '',
    }))
    .filter((player) => player.firstName && player.lastName)

  const sourceSeen = new Set<string>()

  return normalizedPlayers.filter((player) => {
    const key = playerIdentityKey(player)

    if (sourceSeen.has(key)) {
      return false
    }

    sourceSeen.add(key)
    return true
  })
}

export async function insertMissingPlayers(prisma: PrismaClient, players: ImportedPlayer[]) {
  return prisma.$transaction(async (tx) => {
    const existingPlayers = await tx.player.findMany({
      select: { udeId: true, legacyUdeId: true, firstName: true, lastName: true },
    })
    const existingKeys = new Set<string>()
    for (const player of existingPlayers) {
      if (player.legacyUdeId) {
        existingKeys.add(playerIdentityKey({ ...player, udeId: player.legacyUdeId }))
      }
      if (player.udeId && !isTemporaryUdeId(player.udeId)) {
        existingKeys.add(playerIdentityKey(player))
      } else if (!player.legacyUdeId) {
        existingKeys.add(playerIdentityKey({ ...player, udeId: null }))
      }
    }

    const playersToInsert = players.filter(player => !existingKeys.has(playerIdentityKey(player)))
    if (playersToInsert.length) {
      await tx.player.createMany({
        data: playersToInsert.map((player) => {
          const { udeId } = player
          return udeId && (isLegacyTemporaryUdeId(udeId) || isTemporaryUdeId(udeId))
            ? { ...player, udeId: null, legacyUdeId: udeId }
            : player
        }),
      })
    }
    return {
      insertedCount: playersToInsert.length,
      skippedCount: players.length - playersToInsert.length,
    }
  })
}
