'use server'
import { requireStaff } from './access'

import { randomUUID } from 'node:crypto'
import { todayInItaly, tournamentDate } from './tournament-date'
import { automaticRounds, eliminationEntrants, eliminationPairings, eliminationRounds, lateEnrollmentAllowed } from './tournament-rules'
import { Prisma } from '@prisma/client'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'

import {
  MATCH_RESULT,
  SNAPSHOT_REASON,
  TOURN_PROGRESS,
} from './constants'
import { prisma } from './db'
import {
  applyTournamentSnapshot,
  captureTournament,
  createTournamentSnapshot,
  tournamentFingerprint,
  findLatestTournamentSnapshot,
  findRoundStartSnapshot,
  restoreTournamentSnapshot,
} from './tournament-snapshots'
import { generatePairingPlan } from './swiss-pairing'
import { calculateStandings } from './standings'
import { isValidManualPairingDraft, manualPairingFingerprint, parseManualPairingDraft } from './manual-pairing'
import { isOfficialUdeId } from './ude-id'
import { parsePlayerProfile } from './player-profile'
import { parseTournamentMetadata } from './tournament-metadata'

async function hasTop8(tx: Prisma.TransactionClient, tournamentId: string) {
  return (await tx.playoffSeed.count({ where: { tournamentId } })) > 0
}

function tournamentPath(tournamentId: string) {
  return `/tournaments/${tournamentId}`
}

function tournamentPathWithParams(
  tournamentId: string,
  options?: {
    round?: number
    tab?: string
    status?: string
    manualPairing?: boolean
    sourceMatchId?: string
  }
) {
  const params = new URLSearchParams()

  if (options?.round && options.round > 0) {
    params.set('round', String(options.round))
  }

  if (options?.tab) params.set('tab', options.tab)

  if (options?.status) {
    params.set('status', options.status)
  }

  if (options?.manualPairing) {
    params.set('manualPairing', '1')
  }

  if (options?.sourceMatchId) {
    params.set('sourceMatchId', options.sourceMatchId)
  }

  const query = params.toString()
  return query ? `${tournamentPath(tournamentId)}?${query}` : tournamentPath(tournamentId)
}

function getRoundMatches<T extends { roundNumber: number }>(matches: T[], roundNumber: number) {
  return matches.filter((match) => match.roundNumber === roundNumber)
}

function isRoundFinalized(
  standings: Array<{ roundNumber: number }>,
  roundNumber: number
) {
  return roundNumber > 0 && standings.some((standing) => standing.roundNumber === roundNumber)
}

function isPlaceholderMatch(match: {
  player1Id: string | null
  player2Id: string | null
  isBye: boolean
  result: string
}) {
  return Boolean(match.player1Id) && !match.player2Id && !match.isBye && match.result === MATCH_RESULT.PENDING
}

async function getTournamentState(tournamentId: string, tx: Prisma.TransactionClient = prisma) {
  return tx.tournament.findUnique({
    where: { id: tournamentId },
    include: {
      enrollments: { include: { player: true } },
      matches: true,
      standings: true,
    },
  })
}

type TournamentState = NonNullable<Awaited<ReturnType<typeof getTournamentState>>>

async function finalizeRound(tx: Prisma.TransactionClient, tournament: TournamentState) {
  if (isRoundFinalized(tournament.standings, tournament.currentRound)) return true
  const matches = getRoundMatches(tournament.matches, tournament.currentRound)
  if (!matches.length || matches.some(m => m.result === MATCH_RESULT.PENDING || isPlaceholderMatch(m))) return false

  const standings = calculateStandings(
    tournament.enrollments.map(e => e.playerId),
    tournament.matches.filter(m => m.roundNumber <= tournament.currentRound)
  )
  if (standings.length) {
    await tx.standing.createMany({ data: standings.map((standing, index) => ({
      playerId: standing.playerId,
      tournamentId: tournament.id,
      roundNumber: tournament.currentRound,
      matchPoints: standing.matchPoints,
      tiebreaker1: standing.tiebreaker1,
      tiebreaker2: standing.tiebreaker2,
      tiebreaker3: standing.tiebreaker3,
      gamesWon: standing.gamesWon,
      gamesLost: standing.gamesLost,
      gamesDrawn: standing.gamesDrawn,
      rank: index + 1,
    })) })
  }
  return true
}

function hasNextRound(tournament: TournamentState) {
  return tournament.type === 'SINGLE_ELIM'
    ? eliminationEntrants(tournament).length >= 2
    : tournament.currentRound < tournament.roundCount
}

function swissPairings(tournament: TournamentState, nextRound: number) {
  const standings = calculateStandings(tournament.enrollments.map(e => e.playerId), tournament.matches)
  const standingsById = new Map(standings.map(s => [s.playerId, s]))
  return generatePairingPlan(nextRound, tournament.enrollments.map(e => {
    const standing = standingsById.get(e.playerId)
    return {
      playerId: e.playerId,
      firstName: e.player.firstName,
      lastName: e.player.lastName,
      dropped: e.dropped,
      matchPoints: standing?.matchPoints ?? 0,
      tiebreaker1: standing?.tiebreaker1 ?? 0,
      tiebreaker2: standing?.tiebreaker2 ?? 0,
      tiebreaker3: standing?.tiebreaker3 ?? 0,
      history: standing?.history ?? [],
    }
  }))
}

async function generateNextRound(tx: Prisma.TransactionClient, tournament: TournamentState) {
  if (tournament.currentRound === 0 && tournament.type === 'SWISS' && tournament.roundCountMode === 'AUTO') {
    const roundCount = automaticRounds(tournament.enrollments.filter(e => !e.dropped).length)
    await tx.tournament.update({ where: { id: tournament.id }, data: { roundCount } })
  }
  const nextRound = tournament.currentRound + 1
  await createTournamentSnapshot(tournament.id, SNAPSHOT_REASON.BEFORE_ROUND_START, nextRound, tx)
  const elimination = tournament.type === 'SINGLE_ELIM'
  const entrants = elimination ? eliminationEntrants(tournament) : []
  const { pairings, requiresRepair } = elimination
    ? { pairings: eliminationPairings(entrants, nextRound === 1), requiresRepair: false }
    : swissPairings(tournament, nextRound)
  await tx.match.createMany({ data: pairings.map((pairing, index) => ({
    tournamentId: tournament.id,
    roundNumber: nextRound,
    tableNumber: index + 1,
    player1Id: pairing.player1Id,
    player2Id: pairing.player2Id,
    isBye: pairing.isBye,
    isManual: false,
    result: pairing.isBye ? MATCH_RESULT.P1_WIN : MATCH_RESULT.PENDING,
    gamesWon1: pairing.isBye ? 1 : 0,
    gamesWon2: 0,
  })) })
  await tx.tournament.update({
    where: { id: tournament.id },
    data: {
      currentRound: nextRound,
      roundCount: elimination ? tournament.currentRound + eliminationRounds(entrants.length) : undefined,
    },
  })
  return { round: nextRound, requiresRepair }
}

async function normalizeRoundTableNumbers(
  tx: Prisma.TransactionClient,
  tournamentId: string,
  roundNumber: number
) {
  const roundMatches = await tx.match.findMany({
    where: {
      tournamentId,
      roundNumber,
      OR: [{ player2Id: { not: null } }, { isBye: true }],
    },
    orderBy: [{ tableNumber: 'asc' }, { id: 'asc' }],
  })

  for (let index = 0; index < roundMatches.length; index += 1) {
    const match = roundMatches[index]

    if (match.tableNumber === index + 1) {
      continue
    }

    await tx.match.update({
      where: { id: match.id },
      data: { tableNumber: index + 1 },
    })
  }
}

async function rebuildStoredStandings(tx: Prisma.TransactionClient, tournamentId: string, fromRound = 0) {
  const tournament = await tx.tournament.findUnique({
    where: { id: tournamentId },
    include: {
      enrollments: true,
      matches: true,
      standings: {
        select: { roundNumber: true },
      },
    },
  })

  if (!tournament) {
    return
  }

  const storedRounds = Array.from(
    new Set(tournament.standings.filter(s => s.roundNumber >= fromRound).map((standing) => standing.roundNumber))
  ).sort(
    (left, right) => left - right
  )

  await tx.standing.deleteMany({
    where: { tournamentId, roundNumber: { gte: fromRound } },
  })

  if (storedRounds.length === 0) {
    return
  }

  const enrolledPlayerIds = tournament.enrollments.map((enrollment) => enrollment.playerId)

  for (const roundNumber of storedRounds) {
    const standings = calculateStandings(
      enrolledPlayerIds,
      tournament.matches.filter((match) => match.roundNumber <= roundNumber)
    )

    if (standings.length === 0) {
      continue
    }

    await tx.standing.createMany({
      data: standings.map((standing, index) => ({
        playerId: standing.playerId,
        tournamentId,
        roundNumber,
        matchPoints: standing.matchPoints,
        tiebreaker1: standing.tiebreaker1,
        tiebreaker2: standing.tiebreaker2,
        tiebreaker3: standing.tiebreaker3,
        gamesWon: standing.gamesWon,
        gamesLost: standing.gamesLost,
        gamesDrawn: standing.gamesDrawn,
        rank: index + 1,
      })),
    })
  }
}

export async function enrollPlayer(formData: FormData) {
  await requireStaff()
  const playerId = formData.get('playerId')
  const tournamentId = formData.get('tournamentId')
  if (typeof playerId !== 'string' || !playerId || typeof tournamentId !== 'string' || !tournamentId) return

  const status = await prisma.$transaction(async tx => {
    const tournament = await getTournamentState(tournamentId, tx)
    if (!tournament || tournament.progress !== TOURN_PROGRESS.ACTIVE ||
        (tournament.currentRound !== 0 && !lateEnrollmentAllowed(tournament))) {
      return 'late-enrollment-closed'
    }
    try {
      await tx.enrollment.create({ data: { tournamentId, playerId } })
      await tx.tournamentRoundRecovery.deleteMany({ where: { tournamentId } })
      return 'player-enrolled'
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        return 'player-already-enrolled'
      }
      throw error
    }
  })
  revalidatePath(tournamentPath(tournamentId))
  redirect(tournamentPathWithParams(tournamentId, { tab: 'players', status }))
}

export async function createAndEnrollPlayer(formData: FormData) {
  await requireStaff()
  const tournamentId = formData.get('tournamentId')?.toString()
  const firstName = formData.get('firstName')?.toString().trim()
  const lastName = formData.get('lastName')?.toString().trim()
  const udeId = formData.get('udeId')?.toString().trim() ?? ''
  const profile = parsePlayerProfile(formData)

  if (!tournamentId || !firstName || !lastName) {
    return
  }

  if (!profile.ok) {
    redirect(tournamentPathWithParams(tournamentId, { tab: 'players', status: 'invalid-player-profile' }))
  }

  if (udeId && !isOfficialUdeId(udeId)) {
    redirect(tournamentPathWithParams(tournamentId, { tab: 'players', status: 'invalid-ude-id' }))
  }

  const status = await prisma.$transaction(async tx => {
    const tournament = await getTournamentState(tournamentId, tx)
    if (!tournament || tournament.progress !== TOURN_PROGRESS.ACTIVE ||
        (tournament.currentRound !== 0 && !lateEnrollmentAllowed(tournament))) {
      return 'late-enrollment-closed'
    }
    await tx.enrollment.create({
      data: {
        tournament: { connect: { id: tournamentId } },
        player: { create: { firstName, lastName, udeId: udeId || null, ...profile.data } },
      },
    })
    await tx.tournamentRoundRecovery.deleteMany({ where: { tournamentId } })
    return 'player-created-enrolled'
  }).catch(error => {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      return 'player-already-enrolled'
    }
    throw error
  })

  revalidatePath('/players')
  revalidatePath(tournamentPath(tournamentId))
  redirect(tournamentPathWithParams(tournamentId, { tab: 'players', status }))
}

export async function removeEnrollment(playerId: string, tournamentId: string) {
  await requireStaff()
  const removed = await prisma.$transaction(async tx => {
    const { count } = await tx.enrollment.deleteMany({
      where: { playerId, tournamentId, tournament: { progress: 'ACTIVE', currentRound: 0 } },
    })
    if (count) await tx.tournamentRoundRecovery.deleteMany({ where: { tournamentId } })
    return count > 0
  })
  revalidatePath(tournamentPath(tournamentId))
  redirect(tournamentPathWithParams(tournamentId, { tab: 'players', status: removed ? 'enrollment-removed' : 'enrollment-closed' }))
}

export async function dropPlayer(playerId: string, tournamentId: string) {
  await requireStaff()
  const round = await prisma.$transaction(async tx => {
    const tournament = await getTournamentState(tournamentId, tx)
    if (!tournament || tournament.progress !== 'ACTIVE' || await hasTop8(tx, tournamentId)) return null
    if (!tournament.enrollments.some(e => e.playerId === playerId && !e.dropped)) return null
    await createTournamentSnapshot(tournamentId, SNAPSHOT_REASON.BEFORE_DROP_PLAYER, tournament.currentRound, tx)
    await tx.enrollment.update({
      where: { playerId_tournamentId: { playerId, tournamentId } },
      data: { dropped: true, droppedRound: tournament.currentRound },
    })
    return tournament.currentRound
  })
  if (round === null) return
  revalidatePath(tournamentPath(tournamentId))
  redirect(tournamentPathWithParams(tournamentId, { round, status: 'player-dropped' }))
}

export async function restorePlayer(playerId: string, tournamentId: string) {
  await requireStaff()
  const round = await prisma.$transaction(async tx => {
    const tournament = await getTournamentState(tournamentId, tx)

    if (!tournament || tournament.progress !== TOURN_PROGRESS.ACTIVE || await hasTop8(tx, tournamentId)) {
      return null
    }

    const enrollment = tournament.enrollments.find((item) => item.playerId === playerId)

    if (!enrollment || !enrollment.dropped) {
      return null
    }

    await createTournamentSnapshot(
      tournamentId,
      SNAPSHOT_REASON.BEFORE_RESTORE_PLAYER,
      tournament.currentRound, tx
    )

    const missedRounds: number[] = []
    const firstMissedRound = (enrollment.droppedRound ?? 0) + 1

    for (let roundNumber = firstMissedRound; roundNumber <= tournament.currentRound; roundNumber += 1) {
      const alreadyTracked = tournament.matches.some(
        (match) =>
          match.roundNumber === roundNumber &&
          (match.player1Id === playerId || match.player2Id === playerId)
      )

      if (!alreadyTracked) {
        missedRounds.push(roundNumber)
      }
    }

    await tx.enrollment.update({
      where: {
        playerId_tournamentId: {
          playerId,
          tournamentId,
        },
      },
      data: {
        dropped: false,
        droppedRound: null,
      },
    })

    for (const roundNumber of missedRounds) {
      await tx.match.create({
        data: {
          tournamentId,
          roundNumber,
          tableNumber: null,
          player1Id: playerId,
          player2Id: null,
          result: MATCH_RESULT.P2_WIN,
          gamesWon1: 0,
          gamesWon2: 1,
          isBye: false,
          isManual: true,
        },
      })
    }

    await rebuildStoredStandings(tx, tournamentId)
    return tournament.currentRound
  })
  if (round === null) return

  revalidatePath(tournamentPath(tournamentId))
  redirect(
    tournamentPathWithParams(tournamentId, {
      round,
      status: 'player-restored',
    })
  )
}

export async function startRound(tournamentId: string) {
  await requireStaff()
  const generated = await prisma.$transaction(async tx => {
    const tournament = await getTournamentState(tournamentId, tx)
    if (!tournament || tournament.progress !== TOURN_PROGRESS.ACTIVE ||
        await hasTop8(tx, tournamentId) || !hasNextRound(tournament) ||
        !tournament.enrollments.some(e => !e.dropped)) return
    if (tournament.currentRound > 0 && !isRoundFinalized(tournament.standings, tournament.currentRound)) return
    return generateNextRound(tx, tournament)
  })
  revalidatePath(tournamentPath(tournamentId))
  if (generated?.requiresRepair) {
    redirect(tournamentPathWithParams(tournamentId, { round: generated.round, status: 'round-repaired' }))
  }
}

export async function advanceRound(tournamentId: string, expectedRound: number) {
  await requireStaff()
  const outcome = await prisma.$transaction(async tx => {
    const tournament = await getTournamentState(tournamentId, tx)
    if (!tournament || !Number.isSafeInteger(expectedRound) || expectedRound !== tournament.currentRound ||
        tournament.progress !== TOURN_PROGRESS.ACTIVE || !hasNextRound(tournament) || await hasTop8(tx, tournamentId)) {
      return { status: 'round-stale', round: tournament?.currentRound ?? 0 }
    }
    if (!tournament.enrollments.some(e => !e.dropped) ||
        (tournament.currentRound > 0 && !await finalizeRound(tx, tournament))) {
      return { status: 'round-incomplete', round: tournament.currentRound }
    }
    const generated = await generateNextRound(tx, tournament)
    return { status: generated.requiresRepair ? 'round-repaired' : 'round-advanced', round: generated.round }
  })
  revalidatePath(tournamentPath(tournamentId))
  redirect(tournamentPathWithParams(tournamentId, outcome))
}

export async function submitMatchResult(formData: FormData) {
  await requireStaff()
  const matchId = formData.get('matchId') as string
  const winnerId = formData.get('winnerId') as string
  const tournamentId = formData.get('tournamentId') as string
  if (!matchId || !tournamentId || typeof winnerId !== 'string') return

  const round = await prisma.$transaction(async tx => {
    const tournament = await getTournamentState(tournamentId, tx)
    if (!tournament || tournament.progress !== TOURN_PROGRESS.ACTIVE) return null
    if (await tx.playoffSeed.count({ where: { tournamentId } })) return null
    const match = tournament.matches.find(item => item.id === matchId)
    if (match && tournament.type === 'SINGLE_ELIM' && match.roundNumber < tournament.currentRound) return null
    if (match && (match.roundNumber < tournament.currentRound || isRoundFinalized(tournament.standings, match.roundNumber)) && formData.get('allowHistoricalEdit') !== 'true') return null
    if (!match || match.roundNumber > tournament.currentRound ||
        Number(formData.get('expectedRound')) !== tournament.currentRound ||
        formData.get('expectedResult') !== match.result ||
        isPlaceholderMatch(match) || !match.player1Id || !match.player2Id || match.isBye) return null

    let result: string
    let gamesWon1: number
    let gamesWon2: number
    if (winnerId === '' || winnerId === MATCH_RESULT.PENDING) {
      if (match.roundNumber !== tournament.currentRound || isRoundFinalized(tournament.standings, match.roundNumber)) return null
      result = MATCH_RESULT.PENDING
      gamesWon1 = 0
      gamesWon2 = 0
    } else if (winnerId === match.player1Id) {
      result = MATCH_RESULT.P1_WIN
      gamesWon1 = 1
      gamesWon2 = 0
    } else if (winnerId === match.player2Id) {
      result = MATCH_RESULT.P2_WIN
      gamesWon1 = 0
      gamesWon2 = 1
    } else return null

    await createTournamentSnapshot(tournamentId, SNAPSHOT_REASON.BEFORE_UPDATE_MATCH_RESULT,
      tournament.currentRound, tx)
    await tx.match.update({ where: { id: matchId }, data: { result, gamesWon1, gamesWon2 } })
    await tx.tournament.update({ where: { id: tournamentId }, data: { swissFinalized: false } })
    await rebuildStoredStandings(tx, tournamentId, match.roundNumber)
    await tx.tournamentSnapshot.deleteMany({ where: { tournamentId, reason: SNAPSHOT_REASON.BEFORE_ROUND_START, roundNumber: { gt: match.roundNumber } } })
    return match.roundNumber
  })
  if (round === null) {
    revalidatePath(tournamentPath(tournamentId))
    redirect(tournamentPathWithParams(tournamentId, { status: 'round-stale' }))
  }
  revalidatePath(tournamentPath(tournamentId))
  redirect(tournamentPathWithParams(tournamentId, { round, status: 'match-updated' }))
}

export async function endRound(tournamentId: string) {
  await requireStaff()
  await prisma.$transaction(async tx => {
    const tournament = await getTournamentState(tournamentId, tx)
    if (!tournament || tournament.progress !== 'ACTIVE' || tournament.currentRound === 0 ||
        await hasTop8(tx, tournamentId) || isRoundFinalized(tournament.standings, tournament.currentRound)) return
    if (await finalizeRound(tx, tournament)) {
      await tx.tournamentRoundRecovery.deleteMany({ where: { tournamentId } })
    }
  })
  revalidatePath(tournamentPath(tournamentId))
}

export async function undoLastRound(tournamentId: string, expectedRound: number, expectedCheckpoint: string | null) {
  await requireStaff()
  await prisma.$transaction(async tx => {
    if (await tx.tournament.count({ where: { id: tournamentId, ratingPending: { not: null } } })) return
    const before = await captureTournament(tournamentId, tx)
    const latest = await findLatestTournamentSnapshot(tournamentId, tx)
    if (!before || before.tournament.currentRound !== expectedRound || expectedRound < 1 ||
        (latest?.id ?? null) !== expectedCheckpoint || await hasTop8(tx, tournamentId)) return
    await rewindRound(tournamentId, expectedRound, tx)
    const baseline = tournamentFingerprint(await captureTournament(tournamentId, tx))
    await tx.tournamentRoundRecovery.upsert({
      where: { tournamentId },
      create: { tournamentId, roundNumber: expectedRound, data: JSON.stringify(before), baseline },
      update: { id: randomUUID(), roundNumber: expectedRound, data: JSON.stringify(before), baseline },
    })
  })
  revalidatePath(tournamentPath(tournamentId))
}

async function rewindRound(tournamentId: string, round: number, tx: Prisma.TransactionClient) {
  const snapshot = await findRoundStartSnapshot(tournamentId, round, tx)
  if (snapshot) {
    await restoreTournamentSnapshot(snapshot.id, tx)
    return
  }
  await tx.match.deleteMany({ where: { tournamentId, roundNumber: { gte: round } } })
  await tx.standing.deleteMany({ where: { tournamentId, roundNumber: { gte: round } } })
  await tx.tournamentSnapshot.deleteMany({ where: { tournamentId, roundNumber: { gte: round } } })
  await tx.tournament.update({
    where: { id: tournamentId },
    data: { currentRound: round - 1, progress: 'ACTIVE', swissFinalized: false },
  })
}

export async function recoverUndoneRound(tournamentId: string, recoveryId: string) {
  await requireStaff()
  await prisma.$transaction(async tx => {
    if (await tx.tournament.count({ where: { id: tournamentId, ratingPending: { not: null } } })) return
    const recovery = await tx.tournamentRoundRecovery.findUnique({ where: { tournamentId } })
    if (!recovery || recovery.id !== recoveryId || await hasTop8(tx, tournamentId)) return
    if (recovery.baseline !== tournamentFingerprint(await captureTournament(tournamentId, tx))) return
    await createTournamentSnapshot(tournamentId, SNAPSHOT_REASON.BEFORE_ROUND_START, recovery.roundNumber, tx)
    await applyTournamentSnapshot(tournamentId, recovery.data, tx)
  })
  revalidatePath(tournamentPath(tournamentId))
}

export async function closeTournament(tournamentId: string) {
  await requireStaff()
  const outcome = await prisma.$transaction(async tx => {
    const tournament = await getTournamentState(tournamentId, tx)
    if (!tournament || tournament.progress !== TOURN_PROGRESS.ACTIVE) return null
    const matches = getRoundMatches(tournament.matches, tournament.currentRound)
    if (tournament.currentRound > 0 && (!matches.length || matches.some(m => m.result === MATCH_RESULT.PENDING))) {
      return { status: 'round-incomplete', round: tournament.currentRound }
    }
    const playoffs = await tx.playoffMatch.findMany({ where: { tournamentId } })
    if (playoffs.length && !playoffs.some(m => m.stage === 3 && m.winnerId)) return { status: 'round-incomplete', round: tournament.currentRound }
    await createTournamentSnapshot(tournamentId, SNAPSHOT_REASON.BEFORE_CLOSE_TOURNAMENT,
      tournament.currentRound || undefined, tx)
    if (tournament.currentRound > 0 && !await finalizeRound(tx, tournament)) {
      throw new Error('Il round non può essere finalizzato.')
    }
    await tx.tournament.update({ where: { id: tournamentId }, data: { progress: TOURN_PROGRESS.FINISHED } })
    return { status: 'tournament-closed', round: tournament.currentRound }
  })
  revalidatePath(tournamentPath(tournamentId))
  if (outcome) redirect(tournamentPathWithParams(tournamentId, outcome))
}

export async function reopenTournament(tournamentId: string) {
  await requireStaff()
  const round = await prisma.$transaction(async tx => {
    const tournament = await getTournamentState(tournamentId, tx)

    if (!tournament || tournament.ratingPending || tournament.progress !== TOURN_PROGRESS.FINISHED) {
      return null
    }

    await createTournamentSnapshot(
      tournamentId,
      SNAPSHOT_REASON.BEFORE_REOPEN_TOURNAMENT,
      tournament.currentRound, tx
    )

    await tx.tournament.update({
      where: { id: tournamentId },
      data: { progress: TOURN_PROGRESS.ACTIVE },
    })

    return tournament.currentRound
  })
  if (round === null) return

  revalidatePath(tournamentPath(tournamentId))
}

export async function restoreLatestCheckpoint(tournamentId: string, expectedCheckpoint: string) {
  await requireStaff()
  await prisma.$transaction(async tx => {
    if (await tx.tournament.count({ where: { id: tournamentId, ratingPending: { not: null } } })) return
    const snapshot = await findLatestTournamentSnapshot(tournamentId, tx)
    if (!snapshot || snapshot.id !== expectedCheckpoint) return
    if (await hasTop8(tx, tournamentId) &&
        !['BEFORE_PLAYOFF_RESULT', 'BEFORE_PLAYOFF_ADVANCE', SNAPSHOT_REASON.BEFORE_CLOSE_TOURNAMENT,
          SNAPSHOT_REASON.BEFORE_REOPEN_TOURNAMENT].includes(snapshot.reason)) return
    await restoreTournamentSnapshot(snapshot.id, tx)
  })
  revalidatePath(tournamentPath(tournamentId))
}

export async function cancelManualPairing(tournamentId: string) {
  await requireStaff()
  const round = await prisma.$transaction(async tx => {
    const tournament = await getTournamentState(tournamentId, tx)
    if (!tournament || tournament.progress !== 'ACTIVE' || await hasTop8(tx, tournamentId)) return null
    const snapshot = await tx.tournamentSnapshot.findFirst({
      where: { tournamentId, roundNumber: tournament.currentRound, reason: SNAPSHOT_REASON.BEFORE_MANUAL_PAIRING_CHANGE },
      orderBy: { sequence: 'desc' },
    })
    if (!snapshot) return null
    await restoreTournamentSnapshot(snapshot.id, tx)
    return tournament.currentRound
  })
  if (round === null) return
  revalidatePath(tournamentPath(tournamentId))
  redirect(tournamentPathWithParams(tournamentId, { round, status: 'manual-pairing-cancelled' }))
}

export async function repairCurrentRound(tournamentId: string, expectedRound: number, expectedCheckpoint: string | null) {
  await requireStaff()
  const regenerated = await prisma.$transaction(async tx => {
    const tournament = await getTournamentState(tournamentId, tx)
    const latest = await findLatestTournamentSnapshot(tournamentId, tx)
    if (!tournament || tournament.progress !== 'ACTIVE' || !expectedRound ||
        tournament.currentRound !== expectedRound || (latest?.id ?? null) !== expectedCheckpoint ||
        !getRoundMatches(tournament.matches, expectedRound).length ||
        isRoundFinalized(tournament.standings, expectedRound) || await hasTop8(tx, tournamentId)) return
    await rewindRound(tournamentId, expectedRound, tx)
    const restored = await getTournamentState(tournamentId, tx)
    if (!restored?.enrollments.some(e => !e.dropped) || !hasNextRound(restored)) throw new Error('Nessun giocatore disponibile per rigenerare il round.')
    return generateNextRound(tx, restored)
  })
  revalidatePath(tournamentPath(tournamentId))
  if (regenerated?.requiresRepair) redirect(tournamentPathWithParams(tournamentId, { round: regenerated.round, status: 'round-repaired' }))
}

export async function saveManualPairings(formData: FormData) {
  await requireStaff()
  const tournamentId = String(formData.get('tournamentId') ?? '')
  const round = Number(formData.get('round'))
  const baseline = String(formData.get('baseline') ?? '')
  const draft = parseManualPairingDraft(String(formData.get('draft') ?? ''))
  if (!tournamentId) return

  const outcome = await prisma.$transaction(async tx => {
    const tournament = await getTournamentState(tournamentId, tx)
    const currentRound = tournament?.currentRound ?? 0
    const stale = { round: currentRound, status: 'manual-pairing-stale' }
    if (!tournament || !Number.isSafeInteger(round) || round !== currentRound ||
        tournament.progress !== TOURN_PROGRESS.ACTIVE || currentRound === 0 ||
        (isRoundFinalized(tournament.standings, currentRound) || await hasTop8(tx, tournamentId))) return stale
    const matches = getRoundMatches(tournament.matches, currentRound)
    if (baseline !== manualPairingFingerprint(matches, tournament)) return stale
    if (!draft || !draft.length || !matches.length || !isValidManualPairingDraft(draft, matches)) {
      return { round: currentRound, status: 'manual-pairing-invalid' }
    }

    // Original rows keep their IDs, results, flags and table numbers. Persisted
    // legacy placeholders become automatic BYEs just like new unpaired players.
    const preservedIds = draft.flatMap(row => {
      const original = row.id ? matches.find(match => match.id === row.id) : undefined
      return original && !isPlaceholderMatch(original) ? [original.id] : []
    })
    const newRows = draft.filter(row => !row.id || !preservedIds.includes(row.id))
    if (!newRows.length && preservedIds.length === matches.length) {
      return { round: currentRound, status: 'manual-pairings-saved' }
    }
    await createTournamentSnapshot(tournamentId, SNAPSHOT_REASON.BEFORE_MANUAL_PAIRING_CHANGE, currentRound, tx)
    await tx.match.deleteMany({ where: { tournamentId, roundNumber: currentRound, id: { notIn: preservedIds } } })

    const usedTables = new Set(draft.flatMap(row => row.tableNumber === null ? [] : [row.tableNumber]))
    let nextTable = 1
    for (const row of newRows) {
      let tableNumber = row.tableNumber
      if (tableNumber === null) {
        while (usedTables.has(nextTable)) nextTable += 1
        tableNumber = nextTable
        usedTables.add(tableNumber)
      }
      const isBye = row.player2Id === null
      await tx.match.create({ data: {
        tournamentId,
        roundNumber: currentRound,
        tableNumber,
        player1Id: row.player1Id,
        player2Id: row.player2Id,
        isBye,
        isManual: true,
        result: isBye ? MATCH_RESULT.P1_WIN : MATCH_RESULT.PENDING,
        gamesWon1: isBye ? 1 : 0,
        gamesWon2: 0,
      } })
    }
    return { round: currentRound, status: 'manual-pairings-saved' }
  })
  revalidatePath(tournamentPath(tournamentId))
  redirect(tournamentPathWithParams(tournamentId, outcome))
}

export async function splitManualPairing(matchId: string, tournamentId: string) {
  await requireStaff()
  const round = await prisma.$transaction(async tx => {
    if (await hasTop8(tx, tournamentId)) return null
    const tournament = await getTournamentState(tournamentId, tx)

    if (!tournament || tournament.progress !== TOURN_PROGRESS.ACTIVE) {
      return null
    }

    if (isRoundFinalized(tournament.standings, tournament.currentRound)) {
      return null
    }

    const match = tournament.matches.find(
      (item) => item.id === matchId && item.roundNumber === tournament.currentRound
    )

    if (!match) {
      return null
    }

    await createTournamentSnapshot(
      tournamentId,
      SNAPSHOT_REASON.BEFORE_MANUAL_PAIRING_CHANGE,
      tournament.currentRound, tx
    )

      await tx.match.delete({ where: { id: matchId } })

      const playerIds = [match.player1Id, match.player2Id].filter(Boolean) as string[]

      for (const playerId of playerIds) {
        await tx.match.create({
          data: {
            tournamentId,
            roundNumber: tournament.currentRound,
            tableNumber: null,
            player1Id: playerId,
            player2Id: null,
            result: MATCH_RESULT.PENDING,
            gamesWon1: 0,
            gamesWon2: 0,
            isBye: false,
            isManual: true,
          },
        })
      }

      await normalizeRoundTableNumbers(tx, tournamentId, tournament.currentRound)


    return tournament.currentRound
  })
  if (round === null) return

  revalidatePath(tournamentPath(tournamentId))
  redirect(
    tournamentPathWithParams(tournamentId, {
      round,
      status: 'manual-pairing-split',
      manualPairing: true,
    })
  )
}

export async function createManualPairing(formData: FormData) {
  await requireStaff()
  const tournamentId = formData.get('tournamentId') as string
  const player1Id = formData.get('player1Id') as string
  const player2Id = formData.get('player2Id') as string

  if (!tournamentId || !player1Id || !player2Id || player1Id === player2Id) {
    return
  }

  const round = await prisma.$transaction(async tx => {
    if (await hasTop8(tx, tournamentId)) return null
    const tournament = await getTournamentState(tournamentId, tx)

    if (!tournament || tournament.progress !== TOURN_PROGRESS.ACTIVE) {
      return null
    }

    if (isRoundFinalized(tournament.standings, tournament.currentRound)) {
      return null
    }

    const placeholders = getRoundMatches(tournament.matches, tournament.currentRound).filter(isPlaceholderMatch)
    const player1Placeholder = placeholders.find((match) => match.player1Id === player1Id)
    const player2Placeholder = placeholders.find((match) => match.player1Id === player2Id)

    if (!player1Placeholder || !player2Placeholder) {
      return null
    }

    await createTournamentSnapshot(
      tournamentId,
      SNAPSHOT_REASON.BEFORE_MANUAL_PAIRING_CHANGE,
      tournament.currentRound, tx
    )

      await tx.match.deleteMany({
        where: {
          id: {
            in: [player1Placeholder.id, player2Placeholder.id],
          },
        },
      })

      await tx.match.create({
        data: {
          tournamentId,
          roundNumber: tournament.currentRound,
          tableNumber: null,
          player1Id,
          player2Id,
          result: MATCH_RESULT.PENDING,
          gamesWon1: 0,
          gamesWon2: 0,
          isBye: false,
          isManual: true,
        },
      })

      await normalizeRoundTableNumbers(tx, tournamentId, tournament.currentRound)


    return tournament.currentRound
  })
  if (round === null) return

  revalidatePath(tournamentPath(tournamentId))
  redirect(
    tournamentPathWithParams(tournamentId, {
      round,
      status: 'manual-pairing-created',
      manualPairing: true,
    })
  )
}

export async function assignManualBye(formData: FormData) {
  await requireStaff()
  const tournamentId = formData.get('tournamentId') as string
  const playerId = formData.get('playerId') as string

  if (!tournamentId || !playerId) {
    return
  }

  const round = await prisma.$transaction(async tx => {
    if (await hasTop8(tx, tournamentId)) return null
    const tournament = await getTournamentState(tournamentId, tx)

    if (!tournament || tournament.progress !== TOURN_PROGRESS.ACTIVE) {
      return null
    }

    if (isRoundFinalized(tournament.standings, tournament.currentRound)) {
      return null
    }

    const currentRoundMatches = getRoundMatches(tournament.matches, tournament.currentRound)
    const placeholder = currentRoundMatches.find(
      (match) => isPlaceholderMatch(match) && match.player1Id === playerId
    )
    const existingBye = currentRoundMatches.find((match) => match.isBye)

    if (!placeholder || existingBye) {
      return null
    }

    await createTournamentSnapshot(
      tournamentId,
      SNAPSHOT_REASON.BEFORE_MANUAL_PAIRING_CHANGE,
      tournament.currentRound, tx
    )

      await tx.match.update({
        where: { id: placeholder.id },
        data: {
          tableNumber: null,
          result: MATCH_RESULT.P1_WIN,
          gamesWon1: 1,
          gamesWon2: 0,
          isBye: true,
          isManual: true,
        },
      })

      await normalizeRoundTableNumbers(tx, tournamentId, tournament.currentRound)


    return tournament.currentRound
  })
  if (round === null) return

  revalidatePath(tournamentPath(tournamentId))
  redirect(
    tournamentPathWithParams(tournamentId, {
      round,
      status: 'manual-bye-assigned',
      manualPairing: true,
    })
  )
}

export async function createPlayer(formData: FormData) {
  await requireStaff()
  const firstName = formData.get('firstName')?.toString().trim()
  const lastName = formData.get('lastName')?.toString().trim()
  const udeId = formData.get('udeId')?.toString().trim() ?? ''
  const profile = parsePlayerProfile(formData)

  if (!firstName || !lastName) {
    return
  }

  if (!profile.ok) redirect('/players/new?status=invalid-player-profile')

  if (udeId && !isOfficialUdeId(udeId)) redirect('/players/new?status=invalid-ude-id')
  await prisma.player.create({ data: { firstName, lastName, udeId: udeId || null, ...profile.data } })
  revalidatePath('/players')
  redirect('/players')
}

export async function updatePlayer(formData: FormData) {
  await requireStaff()
  const playerId = formData.get('playerId')?.toString()
  const firstName = formData.get('firstName')?.toString().trim()
  const lastName = formData.get('lastName')?.toString().trim()
  const submittedId = formData.get('udeId')?.toString().trim() ?? ''
  const profile = parsePlayerProfile(formData)

  if (!playerId || !firstName || !lastName) {
    return
  }

  if (!profile.ok) redirect(`/players/${encodeURIComponent(playerId)}/edit?status=invalid-player-profile`)

  const existingIdOnly = Boolean(submittedId) && !isOfficialUdeId(submittedId)
  const { count } = await prisma.player.updateMany({
    where: { id: playerId, udeId: existingIdOnly ? submittedId : undefined },
    data: { firstName, lastName, udeId: submittedId || null, ...profile.data },
  })

  if (!count && existingIdOnly) redirect(`/players/${encodeURIComponent(playerId)}/edit?status=invalid-ude-id`)
  revalidatePath('/players')
  redirect('/players')
}

export async function deletePlayer(formData: FormData) {
  await requireStaff()
  const playerId = formData.get('playerId')?.toString()

  if (!playerId) {
    return
  }

  if (await prisma.playoffSeed.count({ where: { playerId } })) redirect('/players?status=player-active-tournament')

  const impactedTournamentIds = await prisma.$transaction(async tx => {
    const activeTournamentReferences = await tx.tournament.findMany({
      where: {
        progress: TOURN_PROGRESS.ACTIVE,
        OR: [
          {
            enrollments: {
              some: { playerId },
            },
          },
          {
            matches: {
              some: {
                OR: [{ player1Id: playerId }, { player2Id: playerId }],
              },
            },
          },
          {
            standings: {
              some: { playerId },
            },
          },
        ],
      },
      select: { id: true },
    })

    if (activeTournamentReferences.length > 0) {
      redirect('/players?status=player-active-tournament')
    }

    const impactedTournaments = await tx.tournament.findMany({
      where: {
        OR: [
          {
            enrollments: {
              some: { playerId },
            },
          },
          {
            matches: {
              some: {
                OR: [{ player1Id: playerId }, { player2Id: playerId }],
              },
            },
          },
          {
            standings: {
              some: { playerId },
            },
          },
        ],
      },
      select: { id: true },
    })

    const impactedTournamentIds = Array.from(
      new Set(impactedTournaments.map((tournament) => tournament.id))
    )

    if (
      await tx.tournament.count({
        where: {
          id: { in: impactedTournamentIds },
          OR: [{ ratingRevision: { gt: 0 } }, { ratingPending: { not: null } }],
        },
      })
    )
      redirect('/players?status=player-active-tournament')
    if (await tx.playoffSeed.count({ where: { OR: [{ playerId }, { tournamentId: { in: impactedTournamentIds } }] } })) {
      redirect('/players?status=player-active-tournament')
    }
    if (impactedTournamentIds.length > 0) {
      await tx.tournamentRoundRecovery.deleteMany({ where: { tournamentId: { in: impactedTournamentIds } } })
      await tx.tournamentSnapshot.deleteMany({
        where: {
          tournamentId: {
            in: impactedTournamentIds,
          },
        },
      })

      await tx.standing.deleteMany({
        where: {
          playerId,
          tournamentId: {
            in: impactedTournamentIds,
          },
        },
      })

      await tx.match.deleteMany({
        where: {
          tournamentId: {
            in: impactedTournamentIds,
          },
          OR: [{ player1Id: playerId }, { player2Id: playerId }],
        },
      })

      await tx.enrollment.deleteMany({
        where: {
          playerId,
          tournamentId: {
            in: impactedTournamentIds,
          },
        },
      })
    }

    const recoveries = await tx.tournamentRoundRecovery.findMany({select: {id: true, data: true}})
    const affected = recoveries.filter(row => JSON.parse(row.data).enrollments.some(
      (enrollment: { playerId: string }) => enrollment.playerId === playerId
    ))
    await tx.tournamentRoundRecovery.deleteMany({where: {id: {in: affected.map(row => row.id)}}})

    await tx.player.delete({
      where: { id: playerId },
    })

    for (const tournamentId of impactedTournamentIds) {
      await rebuildStoredStandings(tx, tournamentId)
    }
    return impactedTournamentIds
  })

  revalidatePath('/players')
  revalidatePath('/tournaments')

  for (const tournamentId of impactedTournamentIds) {
    revalidatePath(tournamentPath(tournamentId))
  }

  redirect('/players?status=player-deleted')
}

export async function createTournament(formData: FormData) {
  await requireStaff()
  const name = formData.get('name') as string
  const type = formData.get('type') as string
  const format = formData.get('format') as string
  const gameId = parseInt(formData.get('gameId') as string)
  const roundCount = parseInt(formData.get('roundCount') as string)
  const metadata = parseTournamentMetadata({
    location: formData.get('location'),
    organizer: formData.get('organizer'),
    referees: formData.get('referees'),
  })

  if (!metadata.ok) redirect('/tournaments/new?status=invalid-metadata')

  const t = await prisma.tournament.create({
    data: {
      name, type, format, gameId,
      ...metadata.value,
      ratingTier: String(formData.get('ratingTier') || 'Local'),
      date: tournamentDate(String(formData.get('playedAt') || todayInItaly())),
      roundCount: Number.isSafeInteger(roundCount) && roundCount > 0 ? roundCount : 4,
      roundCountMode: type !== 'SINGLE_ELIM' && formData.get('roundCountMode') === 'MANUAL' ? 'MANUAL' : 'AUTO',
    },
  })

  redirect('/tournaments/' + t.id)
}

export async function updateTournamentMetadata(tournamentId: string, formData: FormData) {
  await requireStaff()
  const metadata = parseTournamentMetadata({
    location: formData.get('location'),
    organizer: formData.get('organizer'),
    referees: formData.get('referees'),
  })

  if (!metadata.ok) {
    redirect(tournamentPathWithParams(tournamentId, { status: 'invalid-tournament-metadata' }))
  }

  await prisma.tournament.update({
    where: { id: tournamentId },
    data: metadata.value,
  })
  revalidatePath(tournamentPath(tournamentId))
  redirect(tournamentPathWithParams(tournamentId, { status: 'tournament-metadata-updated' }))
}

export async function deleteTournament(tournamentId: string) {
  await requireStaff()
  if (!tournamentId) {
    return
  }

  await prisma.$transaction(async (tx) => {
    if (
      await tx.tournament.count({
        where: {
          id: tournamentId,
          OR: [{ ratingRevision: { gt: 0 } }, { ratingPending: { not: null } }],
        },
      })
    )
      redirect(
        tournamentPathWithParams(tournamentId, {
          status: 'rating-Torneo pubblicato, eliminazione bloccata',
        }),
      )
    await tx.tournamentSnapshot.deleteMany({
      where: { tournamentId },
    })

    await tx.standing.deleteMany({
      where: { tournamentId },
    })

    await tx.match.deleteMany({
      where: { tournamentId },
    })

    await tx.enrollment.deleteMany({
      where: { tournamentId },
    })

    await tx.tournament.delete({
      where: { id: tournamentId },
    })
  })

  revalidatePath('/tournaments')
  redirect('/tournaments?status=tournament-deleted')
}

export async function finalizeSwiss(tournamentId: string) {
  await requireStaff()
  await prisma.$transaction(async tx => {
    const t = await getTournamentState(tournamentId, tx)
    if (!t || t.type !== 'SWISS' || t.progress !== 'ACTIVE' || t.swissFinalized || t.currentRound !== t.roundCount || await hasTop8(tx, tournamentId) || !await finalizeRound(tx, t)) return
    await createTournamentSnapshot(tournamentId, 'BEFORE_SWISS_FINAL', t.currentRound, tx)
    await tx.tournament.update({ where: { id: tournamentId }, data: { swissFinalized: true } })
  })
  revalidatePath(tournamentPath(tournamentId))
  redirect(`${tournamentPath(tournamentId)}?view=standings`)
}

export async function generateTop8(tournamentId: string) {
  await requireStaff()
  const { quarterfinalSeeds } = await import('./tournament-rules')
  await prisma.$transaction(async tx => {
    const t = await getTournamentState(tournamentId, tx)
    if (!t || t.type !== 'SWISS' || t.progress !== 'ACTIVE' || !t.swissFinalized || t.roundCount < 5 || await tx.playoffSeed.count({ where: { tournamentId } })) return
    const active = new Set(t.enrollments.filter(e => !e.dropped).map(e => e.playerId))
    const top = calculateStandings(t.enrollments.map(e => e.playerId), t.matches).filter(s => active.has(s.playerId)).slice(0, 8)
    if (top.length !== 8) return
    await createTournamentSnapshot(tournamentId, 'BEFORE_TOP8', t.currentRound, tx)
    await tx.playoffSeed.createMany({ data: top.map((p,i) => ({ tournamentId, playerId: p.playerId, seed: i+1 })) })
    await tx.playoffMatch.createMany({ data: quarterfinalSeeds.map(([a,b],i) => ({ tournamentId, stage: 1, tableNumber: i+1, player1Id: top[a-1].playerId, player2Id: top[b-1].playerId })) })
  })
  revalidatePath(tournamentPath(tournamentId))
}

export async function cancelTop8(tournamentId: string) {
  await requireStaff()
  await prisma.$transaction(async tx => {
    const t = await getTournamentState(tournamentId, tx)
    if (!t || t.progress !== 'ACTIVE' || !await hasTop8(tx, tournamentId)) return
    await createTournamentSnapshot(tournamentId, 'BEFORE_CANCEL_TOP8', t.currentRound, tx)
    await tx.playoffMatch.deleteMany({ where: { tournamentId } })
    await tx.playoffSeed.deleteMany({ where: { tournamentId } })
    await tx.tournament.update({ where: { id: tournamentId }, data: { swissFinalized: false } })
  })
  revalidatePath(tournamentPath(tournamentId))
}

export async function savePlayoffResult(form: FormData) {
  await requireStaff()
  const tournamentId = String(form.get('tournamentId') ?? '')
  await prisma.$transaction(async tx => {
    const t = await getTournamentState(tournamentId, tx)
    const m = await tx.playoffMatch.findUnique({ where: { id: String(form.get('matchId')) } })
    const winnerId = String(form.get('winnerId'))
    if (!t || t.progress !== 'ACTIVE' || !m || m.tournamentId !== tournamentId || ![m.player1Id, m.player2Id].includes(winnerId) || (m.winnerId ?? '') !== form.get('expectedWinner')) return
    const later = await tx.playoffMatch.count({ where: { tournamentId, stage: { gt: m.stage } } })
    if (later && form.get('clearLater') !== 'true') return
    await createTournamentSnapshot(tournamentId, 'BEFORE_PLAYOFF_RESULT', t.currentRound, tx)
    if (later) await tx.playoffMatch.deleteMany({ where: { tournamentId, stage: { gt: m.stage } } })
    await tx.playoffMatch.update({ where: { id: m.id }, data: { winnerId } })
  })
  revalidatePath(tournamentPath(tournamentId))
}

export async function advancePlayoff(tournamentId: string, stage: number) {
  await requireStaff()
  const { nextPlayoffPairs } = await import('./tournament-rules')
  await prisma.$transaction(async tx => {
    const t = await getTournamentState(tournamentId, tx)
    if (!t || t.progress !== 'ACTIVE' || ![1,2].includes(stage)) return
    const matches = await tx.playoffMatch.findMany({ where: { tournamentId }, orderBy: { tableNumber: 'asc' } })
    const current = matches.filter(m => m.stage === stage)
    if (matches.some(m => m.stage > stage) || current.length !== (stage === 1 ? 4 : 2) || current.some(m => !m.winnerId)) return
    await createTournamentSnapshot(tournamentId, 'BEFORE_PLAYOFF_ADVANCE', t.currentRound, tx)
    await tx.playoffMatch.createMany({ data: nextPlayoffPairs(current.map(m => m.winnerId!), stage).map(([player1Id,player2Id], i) => ({ tournamentId, stage: stage+1, tableNumber: i+1, player1Id, player2Id })) })
  })
  revalidatePath(tournamentPath(tournamentId))
}

export async function configureRounds(form: FormData) {
  await requireStaff()
  const tournamentId = String(form.get('tournamentId') ?? '')
  const mode = form.get('roundCountMode')
  const roundCount = Number(form.get('roundCount'))
  if (!['AUTO','MANUAL'].includes(String(mode)) || !Number.isSafeInteger(roundCount) || roundCount < 1) return
  await prisma.$transaction(async tx => {
    const { count } = await tx.tournament.updateMany({
      where: { id: tournamentId, type: 'SWISS', currentRound: 0, progress: 'ACTIVE' },
      data: { roundCountMode: String(mode), roundCount },
    })
    if (count) await tx.tournamentRoundRecovery.deleteMany({ where: { tournamentId } })
  })
  revalidatePath(tournamentPath(tournamentId))
}
