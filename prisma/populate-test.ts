import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { PrismaClient } from '@prisma/client'

import { MATCH_RESULT, SNAPSHOT_REASON } from '../src/lib/constants'
import { calculateStandings } from '../src/lib/standings'
import { generatePairings } from '../src/lib/swiss-pairing'
import { automaticRounds } from '../src/lib/tournament-rules'
import { createTournamentSnapshot } from '../src/lib/tournament-snapshots'

const args = process.argv.slice(2)
if (args.length && (args.length !== 2 || args[0] !== '--database')) {
  throw new Error('Uso: tsx prisma/populate-test.ts [--database percorso.db]')
}
const databasePath = args.length
  ? resolve(args[1])
  : fileURLToPath(new URL('./test.db', import.meta.url))
const prisma = new PrismaClient({ datasources: { db: { url: `file:${databasePath}` } } })

const firstNames = ['Andrea', 'Giulia', 'Marco', 'Sara', 'Luca', 'Elena', 'Matteo', 'Chiara', 'Davide', 'Alice', 'Simone', 'Martina']
const lastNames = ['Rossi', 'Bianchi', 'Verdi', 'Russo', 'Ferrari', 'Romano']
const scenarios = [
  { id: 'mock-tournament-20-new', name: 'MOCK · 20 giocatori · Da avviare', players: 20, round: 0 },
  { id: 'mock-tournament-24-active', name: 'MOCK · 24 giocatori · Round 2', players: 24, round: 2 },
  { id: 'mock-tournament-30-new', name: 'MOCK · 30 giocatori · Da avviare', players: 30, round: 0 },
  { id: 'mock-tournament-30-active', name: 'MOCK · 30 giocatori · Round 3', players: 30, round: 3 },
  { id: 'mock-tournament-60-active', name: 'MOCK · 60 giocatori · Round 4', players: 60, round: 4 },
  { id: 'mock-tournament-50-new', name: 'MOCK · 50 giocatori · Da avviare', players: 50, round: 0 },
]

async function main() {
  if (!existsSync(databasePath)) {
    throw new Error(`Database assente: ${databasePath}. Per preparare quello di test esegui npm run db:test:prepare.`)
  }

  const summary = await prisma.$transaction(async (tx) => {
    const playerIds: string[] = []
    let addedPlayers = 0
    for (let index = 0; index < 72; index++) {
      const id = `mock-player-${String(index + 1).padStart(3, '0')}`
      playerIds.push(id)
      if (await tx.player.findUnique({ where: { id } })) continue
      await tx.player.create({ data: {
        id,
        firstName: firstNames[index % firstNames.length],
        lastName: `${lastNames[Math.floor(index / firstNames.length)]} (Mock)`,
      } })
      addedPlayers++
    }

    let addedTournaments = 0
    for (let scenarioIndex = 0; scenarioIndex < scenarios.length; scenarioIndex++) {
      const scenario = scenarios[scenarioIndex]
      // Preserve any results or edits made while trying an existing scenario.
      if (await tx.tournament.findUnique({ where: { id: scenario.id } })) continue
      const enrolledIds = Array.from({ length: scenario.players }, (_, index) => playerIds[(index + scenarioIndex * 7) % playerIds.length])
      await tx.tournament.create({ data: {
        id: scenario.id,
        name: scenario.name,
        roundCount: automaticRounds(scenario.players),
        roundCountMode: 'AUTO',
        enrollments: { create: enrolledIds.map(playerId => ({ playerId })) },
      } })

      for (let round = 1; round <= scenario.round; round++) {
        await createTournamentSnapshot(scenario.id, SNAPSHOT_REASON.BEFORE_ROUND_START, round, tx)
        const history = await tx.match.findMany({ where: { tournamentId: scenario.id }, orderBy: [{ roundNumber: 'asc' }, { tableNumber: 'asc' }] })
        const standings = calculateStandings(enrolledIds, history)
        const pairings = generatePairings(round, standings)
        await tx.match.createMany({ data: pairings.map((pairing, index) => {
          const pending = round === scenario.round && index % 3 !== 0
          const outcome = (index + round) % 5
          const result = pending ? MATCH_RESULT.PENDING
            : outcome === 0 ? MATCH_RESULT.DRAW
              : outcome % 2 === 0 ? MATCH_RESULT.P2_WIN : MATCH_RESULT.P1_WIN
          return {
            ...pairing,
            tournamentId: scenario.id,
            roundNumber: round,
            tableNumber: index + 1,
            result,
            gamesWon1: result === MATCH_RESULT.P1_WIN || result === MATCH_RESULT.DRAW ? 1 : 0,
            gamesWon2: result === MATCH_RESULT.P2_WIN || result === MATCH_RESULT.DRAW ? 1 : 0,
          }
        }) })
        await tx.tournament.update({ where: { id: scenario.id }, data: { currentRound: round } })

        if (round < scenario.round) {
          const matches = await tx.match.findMany({ where: { tournamentId: scenario.id }, orderBy: [{ roundNumber: 'asc' }, { tableNumber: 'asc' }] })
          await tx.standing.createMany({ data: calculateStandings(enrolledIds, matches).map(({ history: _history, ...standing }, index) => ({
            ...standing,
            tournamentId: scenario.id,
            roundNumber: round,
            rank: index + 1,
          })) })
        }
      }
      addedTournaments++
    }
    return { addedPlayers, addedTournaments }
  }, { timeout: 30_000 })

  console.log(`Database ${databasePath}: aggiunti ${summary.addedPlayers} giocatori mock e ${summary.addedTournaments} tornei. Dati esistenti conservati.`)
}

main()
  .catch((error) => {
    console.error(error)
    process.exitCode = 1
  })
  .finally(() => prisma.$disconnect())
