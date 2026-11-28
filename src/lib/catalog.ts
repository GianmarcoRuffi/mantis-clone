import { Prisma, PrismaClient } from '@prisma/client'
import { isLegacyTemporaryUdeId, isTemporaryUdeId } from './ude-id'
import { parseCatalog, type CatalogPlayer, type CatalogV1 } from './catalog-format'
import { playerIdentityKey } from './player-identity'

export type CatalogCounts = {
  playersInserted: number
  playersSkipped: number
  tournamentsInserted: number
  tournamentsSkipped: number
}

type CatalogDatabase = Pick<Prisma.TransactionClient, 'player' | 'tournament'>

type CatalogImportPlan = {
  players: Prisma.PlayerCreateManyInput[]
  tournaments: Prisma.TournamentCreateManyInput[]
  counts: CatalogCounts
}

function playerInsertData(player: CatalogPlayer): Prisma.PlayerCreateManyInput {
  const udeId = player.udeId ?? null
  if (udeId && (isLegacyTemporaryUdeId(udeId) || isTemporaryUdeId(udeId))) {
    return {
      firstName: player.firstName,
      lastName: player.lastName,
      udeId: null,
      legacyUdeId: udeId,
    }
  }
  return { firstName: player.firstName, lastName: player.lastName, udeId }
}

async function planCatalogImport(
  database: CatalogDatabase,
  catalog: CatalogV1,
): Promise<CatalogImportPlan> {
  const [existingPlayers, existingTournaments] = await Promise.all([
    database.player.findMany({
      select: { firstName: true, lastName: true, udeId: true, legacyUdeId: true },
    }),
    database.tournament.findMany({
      select: { id: true, legacySourceId: true },
    }),
  ])
  const playerKeys = new Set<string>()
  for (const player of existingPlayers) {
    if (player.legacyUdeId) {
      playerKeys.add(playerIdentityKey({ ...player, udeId: player.legacyUdeId }))
    }
    if (player.udeId && !isTemporaryUdeId(player.udeId)) {
      playerKeys.add(playerIdentityKey(player))
    } else if (!player.legacyUdeId) {
      playerKeys.add(playerIdentityKey({ ...player, udeId: null }))
    }
  }

  const players: Prisma.PlayerCreateManyInput[] = []
  let playersSkipped = 0
  for (const player of catalog.players) {
    const key = playerIdentityKey({ ...player, udeId: player.udeId ?? null })
    if (playerKeys.has(key)) {
      playersSkipped += 1
      continue
    }
    playerKeys.add(key)
    players.push(playerInsertData(player))
  }

  const tournamentKeys = new Set(
    existingTournaments.map(tournament => tournament.legacySourceId ?? tournament.id),
  )
  const tournaments: Prisma.TournamentCreateManyInput[] = []
  let tournamentsSkipped = 0
  for (const tournament of catalog.tournaments) {
    if (tournamentKeys.has(tournament.sourceId)) {
      tournamentsSkipped += 1
      continue
    }
    tournamentKeys.add(tournament.sourceId)
    tournaments.push({
      legacySourceId: tournament.sourceId,
      name: tournament.name,
      date: new Date(`${tournament.date}T00:00:00.000Z`),
      type: tournament.type,
      format: tournament.format,
      gameId: tournament.gameId,
      roundCount: tournament.roundCount,
      currentRound: 0,
      progress: 'FINISHED',
      location: tournament.location ?? null,
    })
  }

  return {
    players,
    tournaments,
    counts: {
      playersInserted: players.length,
      playersSkipped,
      tournamentsInserted: tournaments.length,
      tournamentsSkipped,
    },
  }
}

export async function previewCatalog(
  prisma: PrismaClient,
  catalog: CatalogV1,
): Promise<CatalogCounts> {
  const parsedCatalog = parseCatalog(catalog)
  const plan = await planCatalogImport(prisma, parsedCatalog)
  return plan.counts
}

export async function importCatalog(
  prisma: PrismaClient,
  catalog: CatalogV1,
): Promise<CatalogCounts> {
  const parsedCatalog = parseCatalog(catalog)
  return prisma.$transaction(async transaction => {
    const plan = await planCatalogImport(transaction, parsedCatalog)
    if (plan.players.length) await transaction.player.createMany({ data: plan.players })
    if (plan.tournaments.length) await transaction.tournament.createMany({ data: plan.tournaments })
    return plan.counts
  })
}

export async function exportCatalog(prisma: PrismaClient): Promise<CatalogV1> {
  const [players, tournaments] = await Promise.all([
    prisma.player.findMany({
      select: { firstName: true, lastName: true, udeId: true, legacyUdeId: true },
    }),
    prisma.tournament.findMany({
      select: {
        id: true,
        legacySourceId: true,
        name: true,
        date: true,
        type: true,
        format: true,
        gameId: true,
        roundCount: true,
        location: true,
      },
    }),
  ])

  const exportedPlayers = players.map(player => {
    const udeId = player.udeId || player.legacyUdeId
    return {
      firstName: player.firstName,
      lastName: player.lastName,
      ...(udeId ? { udeId } : {}),
    }
  })
  exportedPlayers.sort((a, b) =>
    a.lastName < b.lastName ? -1 : a.lastName > b.lastName ? 1
      : a.firstName < b.firstName ? -1 : a.firstName > b.firstName ? 1
        : (a.udeId ?? '') < (b.udeId ?? '') ? -1 : (a.udeId ?? '') > (b.udeId ?? '') ? 1 : 0,
  )

  const exportedTournaments = tournaments.map(tournament => ({
    sourceId: tournament.legacySourceId ?? tournament.id,
    name: tournament.name,
    date: tournament.date.toISOString().slice(0, 10),
    type: tournament.type,
    format: tournament.format,
    gameId: tournament.gameId,
    roundCount: tournament.roundCount,
    ...(tournament.location ? { location: tournament.location } : {}),
  }))
  exportedTournaments.sort((a, b) =>
    a.date < b.date ? -1 : a.date > b.date ? 1
      : a.name < b.name ? -1 : a.name > b.name ? 1
        : a.sourceId < b.sourceId ? -1 : a.sourceId > b.sourceId ? 1 : 0,
  )

  return { version: 1, players: exportedPlayers, tournaments: exportedTournaments }
}
