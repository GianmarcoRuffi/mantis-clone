import { existsSync } from 'node:fs'

import { PrismaClient } from '@prisma/client'

import { insertMissingPlayers, loadPlayersFromMdb, resolveDefaultMdbPath } from './mantis-player-import'

const prisma = new PrismaClient()

async function main() {
  const mdbPath = process.env.MANTIS_MDB_PATH ?? resolveDefaultMdbPath()

  if (!existsSync(mdbPath)) {
    throw new Error(`MDB non trovato: ${mdbPath}`)
  }

  const players = await loadPlayersFromMdb(mdbPath)

  const { insertedCount } = await insertMissingPlayers(prisma, players)

  console.log(`Seed completato: ${insertedCount} giocatori importati da ${mdbPath}.`)
}

main()
  .catch((e) => {
    console.error(e)
    process.exit(1)
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
