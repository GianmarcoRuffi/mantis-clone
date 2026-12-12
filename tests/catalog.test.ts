import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { after, afterEach, before, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { PrismaClient } from '@prisma/client'
import type { CatalogV1 } from '../src/lib/catalog-format'
import { exportCatalog, importCatalog, previewCatalog } from '../src/lib/catalog'

const projectRoot = fileURLToPath(new URL('..', import.meta.url))
const temporaryDirectory = mkdtempSync(path.join(tmpdir(), 'mantis-catalog-'))
const databaseUrl = `file:${path.join(temporaryDirectory, 'catalog.db')}`
const prisma = new PrismaClient({ datasources: { db: { url: databaseUrl } } })

function validCatalog(): CatalogV1 {
  return {
    version: 1,
    players: [
      { firstName: 'Ada', lastName: 'Lovelace', udeId: '123456789' },
      { firstName: 'Grace', lastName: 'Hopper' },
    ],
    tournaments: [
      {
        sourceId: 'legacy-17',
        name: 'Regional Milano',
        date: '2024-06-10',
        type: 'SWISS',
        format: 'CONSTRUCTED',
        gameId: 1,
        roundCount: 5,
        location: 'Milano',
      },
    ],
  }
}

before(async () => {
  writeFileSync(path.join(temporaryDirectory, 'catalog.db'), '')
  execFileSync(
    process.execPath,
    [
      path.join(projectRoot, 'node_modules/prisma/build/index.js'),
      'db',
      'push',
      '--skip-generate',
      '--schema',
      path.join(projectRoot, 'prisma/schema.prisma'),
    ],
    {
      cwd: projectRoot,
      env: { ...process.env, DATABASE_URL: databaseUrl },
      stdio: 'pipe',
    },
  )
  await prisma.$connect()
})

afterEach(async () => {
  await prisma.tournament.deleteMany()
  await prisma.player.deleteMany()
})

after(async () => {
  await prisma.$disconnect()
  rmSync(temporaryDirectory, { recursive: true, force: true })
})

test('previewCatalog counts insertions without writing to the database', async () => {
  const counts = await previewCatalog(prisma, validCatalog())

  assert.deepEqual(counts, {
    playersInserted: 2,
    playersSkipped: 0,
    tournamentsInserted: 1,
    tournamentsSkipped: 0,
  })
  assert.equal(await prisma.player.count(), 0)
  assert.equal(await prisma.tournament.count(), 0)
})

test('importCatalog inserts historical records and is idempotent', async () => {
  const catalog = validCatalog()
  const firstImport = await importCatalog(prisma, catalog)
  const secondImport = await importCatalog(prisma, catalog)

  assert.deepEqual(firstImport, {
    playersInserted: 2,
    playersSkipped: 0,
    tournamentsInserted: 1,
    tournamentsSkipped: 0,
  })
  assert.deepEqual(secondImport, {
    playersInserted: 0,
    playersSkipped: 2,
    tournamentsInserted: 0,
    tournamentsSkipped: 1,
  })

  const tournament = await prisma.tournament.findUnique({
    where: { legacySourceId: 'legacy-17' },
  })
  assert.equal(tournament?.progress, 'FINISHED')
  assert.equal(tournament?.currentRound, 0)
  assert.equal(await prisma.enrollment.count(), 0)
  assert.equal(await prisma.match.count(), 0)
})

test('importCatalog rejects invalid input without writing any records', async () => {
  const catalog = validCatalog()
  catalog.tournaments[0].date = '2024-02-31'

  await assert.rejects(
    importCatalog(prisma, catalog),
    /date non è una data di calendario valida/,
  )
  assert.equal(await prisma.player.count(), 0)
  assert.equal(await prisma.tournament.count(), 0)
})

test('importCatalog preserves local profiles and treats different UDE IDs as distinct', async () => {
  await prisma.player.create({
    data: {
      firstName: 'Ada',
      lastName: 'Lovelace',
      address: 'Via locale 1',
      primaryEmail: 'ada@example.test',
    },
  })
  const catalog: CatalogV1 = {
    version: 1,
    players: [
      { firstName: 'ADA', lastName: 'LOVELACE' },
      { firstName: 'Grace', lastName: 'Hopper', udeId: '111111111' },
      { firstName: 'Grace', lastName: 'Hopper', udeId: '222222222' },
    ],
    tournaments: [],
  }

  const counts = await importCatalog(prisma, catalog)
  const players = await prisma.player.findMany({ orderBy: { udeId: 'asc' } })

  assert.deepEqual(counts, {
    playersInserted: 2,
    playersSkipped: 1,
    tournamentsInserted: 0,
    tournamentsSkipped: 0,
  })
  assert.equal(players.length, 3)
  assert.equal(players.find(player => player.firstName === 'Ada')?.address, 'Via locale 1')
  assert.equal(players.find(player => player.firstName === 'Ada')?.primaryEmail, 'ada@example.test')
})

test('exportCatalog sorts records and re-imports tournaments with distinct source IDs', async () => {
  const catalog: CatalogV1 = {
    version: 1,
    players: [
      { firstName: 'Ada', lastName: 'Lovelace', udeId: '123456789' },
      { firstName: 'Grace', lastName: 'Hopper' },
    ],
    tournaments: [
      {
        sourceId: 'legacy-b',
        name: 'Regional',
        date: '2024-06-10',
        type: 'SWISS',
        format: 'CONSTRUCTED',
        gameId: 1,
        roundCount: 5,
      },
      {
        sourceId: 'legacy-a',
        name: 'Regional',
        date: '2024-06-10',
        type: 'SWISS',
        format: 'CONSTRUCTED',
        gameId: 1,
        roundCount: 5,
      },
    ],
  }

  await importCatalog(prisma, catalog)
  const exported = await exportCatalog(prisma)

  assert.deepEqual(exported, {
    version: 1,
    players: [
      { firstName: 'Grace', lastName: 'Hopper' },
      { firstName: 'Ada', lastName: 'Lovelace', udeId: '123456789' },
    ],
    tournaments: [
      { ...catalog.tournaments[1] },
      { ...catalog.tournaments[0] },
    ],
  })
  assert.equal(await prisma.tournament.count(), 2)

  const reimport = await importCatalog(prisma, exported)
  assert.deepEqual(reimport, {
    playersInserted: 0,
    playersSkipped: 2,
    tournamentsInserted: 0,
    tournamentsSkipped: 2,
  })
  assert.deepEqual(await exportCatalog(prisma), exported)
})
