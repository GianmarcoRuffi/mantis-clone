import { createHash } from 'node:crypto'
import { prisma } from './db'
import { alignLegacyRules } from './legacy-rules-migration'
import type { Prisma } from '@prisma/client'

export type TournamentSnapshotPayload = {
  tournament: {
    currentRound: number
    progress: string
    swissFinalized?: boolean
    roundCountMode?: string
    roundCount?: number
  }
  playoffSeeds?: Array<{ id: string; tournamentId: string; playerId: string; seed: number }>
  playoffMatches?: Array<{ id: string; tournamentId: string; stage: number; tableNumber: number; player1Id: string; player2Id: string; winnerId: string | null }>
  enrollments: Array<{
    id: string
    playerId: string
    tournamentId: string
    dropped: boolean
    droppedRound: number | null
  }>
  matches: Array<{
    id: string
    tournamentId: string
    roundNumber: number
    tableNumber: number | null
    player1Id: string | null
    player2Id: string | null
    result: string
    gamesWon1: number
    gamesWon2: number
    isBye: boolean
    isManual: boolean
  }>
  standings: Array<{
    id: string
    playerId: string
    tournamentId: string
    roundNumber: number
    matchPoints: number
    tiebreaker1?: number
    tiebreaker2?: number
    tiebreaker3?: number
    gamesWon: number
    gamesLost: number
    gamesDrawn: number
    rank: number | null
  }>
}

function parseSnapshotPayload(data: string): TournamentSnapshotPayload {
  const payload = JSON.parse(data)
  return payload.version === 1 ? payload : alignLegacyRules(payload)
}

export async function captureTournament(tournamentId: string, tx: Prisma.TransactionClient) {
  const tournament = await tx.tournament.findUnique({
    where: { id: tournamentId },
    include: {
      playoffSeeds: { orderBy: { id: 'asc' } },
      playoffMatches: { orderBy: { id: 'asc' } },
      enrollments: {
        orderBy: { id: 'asc' },
      },
      matches: {
        orderBy: [
          { roundNumber: 'asc' },
          { tableNumber: 'asc' },
          { id: 'asc' },
        ],
      },
      standings: {
        orderBy: [
          { roundNumber: 'asc' },
          { rank: 'asc' },
          { id: 'asc' },
        ],
      },
    },
  })

  if (!tournament) {
    return null
  }

  const payload: TournamentSnapshotPayload = {
    tournament: {
      currentRound: tournament.currentRound,
      progress: tournament.progress,
      swissFinalized: tournament.swissFinalized,
      roundCountMode: tournament.roundCountMode,
      roundCount: tournament.roundCount,
    },
    playoffSeeds: tournament.playoffSeeds,
    playoffMatches: tournament.playoffMatches,
    enrollments: tournament.enrollments.map((enrollment) => ({
      id: enrollment.id,
      playerId: enrollment.playerId,
      tournamentId: enrollment.tournamentId,
      dropped: enrollment.dropped,
      droppedRound: enrollment.droppedRound,
    })),
    matches: tournament.matches.map((match) => ({
      id: match.id,
      tournamentId: match.tournamentId,
      roundNumber: match.roundNumber,
      tableNumber: match.tableNumber,
      player1Id: match.player1Id,
      player2Id: match.player2Id,
      result: match.result,
      gamesWon1: match.gamesWon1,
      gamesWon2: match.gamesWon2,
      isBye: match.isBye,
      isManual: match.isManual,
    })),
    standings: tournament.standings.map((standing) => ({
      id: standing.id,
      playerId: standing.playerId,
      tournamentId: standing.tournamentId,
      roundNumber: standing.roundNumber,
      matchPoints: standing.matchPoints,
      tiebreaker1: standing.tiebreaker1,
      tiebreaker2: standing.tiebreaker2,
      tiebreaker3: standing.tiebreaker3,
      gamesWon: standing.gamesWon,
      gamesLost: standing.gamesLost,
      gamesDrawn: standing.gamesDrawn,
      rank: standing.rank,
    })),
  }

  return { version: 1 as const, ...payload }
}

export function tournamentFingerprint(payload: Awaited<ReturnType<typeof captureTournament>>) {
  return createHash('sha256').update(JSON.stringify(payload)).digest('hex')
}

export async function createTournamentSnapshot(tournamentId: string, reason: string, roundNumber?: number, tx: Prisma.TransactionClient = prisma) {
  const payload = await captureTournament(tournamentId, tx)
  if (!payload) return null
  await tx.tournamentRoundRecovery.deleteMany({ where: { tournamentId } })
  return tx.tournamentSnapshot.create({
    data: {
      tournamentId,
      reason,
      roundNumber,
      data: JSON.stringify(payload),
    },
  })
}

export async function findLatestTournamentSnapshot(tournamentId: string, tx: Prisma.TransactionClient = prisma) {
  return tx.tournamentSnapshot.findFirst({
    where: { tournamentId },
    orderBy: { sequence: 'desc' },
  })
}

export async function findRoundStartSnapshot(tournamentId: string, roundNumber: number, tx: Prisma.TransactionClient = prisma) {
  return tx.tournamentSnapshot.findFirst({
    where: {
      tournamentId,
      reason: 'BEFORE_ROUND_START',
      roundNumber,
    },
    orderBy: { sequence: 'desc' },
  })
}

export async function restoreTournamentSnapshot(snapshotId: string, tx: Prisma.TransactionClient) {
  const snapshot = await tx.tournamentSnapshot.findUnique({ where: { id: snapshotId } })
  if (!snapshot) return
  await applyTournamentSnapshot(snapshot.tournamentId, snapshot.data, tx)
  await tx.tournamentSnapshot.deleteMany({
    where: { tournamentId: snapshot.tournamentId, sequence: { gte: snapshot.sequence } },
  })
  await tx.tournamentRoundRecovery.deleteMany({ where: { tournamentId: snapshot.tournamentId } })
}

export async function applyTournamentSnapshot(tournamentId: string, data: string, tx: Prisma.TransactionClient) {
  const payload = parseSnapshotPayload(data)
  await tx.playoffMatch.deleteMany({ where: { tournamentId: tournamentId } })
  await tx.playoffSeed.deleteMany({ where: { tournamentId: tournamentId } })
  if (payload.playoffSeeds?.length) await tx.playoffSeed.createMany({ data: payload.playoffSeeds })
  if (payload.playoffMatches?.length) await tx.playoffMatch.createMany({ data: payload.playoffMatches })
  await tx.standing.deleteMany({
    where: { tournamentId: tournamentId },
  })

  await tx.match.deleteMany({
    where: { tournamentId: tournamentId },
  })

  await tx.enrollment.deleteMany({
    where: { tournamentId: tournamentId },
  })

  await tx.tournament.update({
    where: { id: tournamentId },
    data: {
      currentRound: payload.tournament.currentRound,
      progress: payload.tournament.progress,
      swissFinalized: payload.tournament.swissFinalized ?? false,
      roundCountMode: payload.tournament.roundCountMode,
      roundCount: payload.tournament.roundCount,
    },
  })

  if (payload.enrollments.length > 0) {
    await tx.enrollment.createMany({
      data: payload.enrollments,
    })
  }

  if (payload.matches.length > 0) {
    await tx.match.createMany({
      data: payload.matches,
    })
  }

  if (payload.standings.length > 0) {
    await tx.standing.createMany({
      data: payload.standings.map((standing) => ({
        id: standing.id,
        playerId: standing.playerId,
        tournamentId: standing.tournamentId,
        roundNumber: standing.roundNumber,
        matchPoints: standing.matchPoints,
        tiebreaker1: standing.tiebreaker1 ?? 0,
        tiebreaker2: standing.tiebreaker2 ?? 0,
        tiebreaker3: standing.tiebreaker3 ?? 0,
        gamesWon: standing.gamesWon,
        gamesLost: standing.gamesLost,
        gamesDrawn: standing.gamesDrawn,
        rank: standing.rank,
      })),
    })
  }
}
