import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { after, before, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { PrismaClient } from '@prisma/client'

const projectRoot = fileURLToPath(new URL('..', import.meta.url))
const temporaryDirectory = mkdtempSync(path.join(tmpdir(), 'mantis-rating-publish-'))
const databaseUrl = `file:${path.join(temporaryDirectory, 'rating.db')}`
const configDirectory = path.join(temporaryDirectory, 'config')
const prisma = new PrismaClient({ datasources: { db: { url: databaseUrl } } })
const originalEnvironment = {
  DATABASE_URL: process.env.DATABASE_URL,
  MANTIS_CONFIG_DIR: process.env.MANTIS_CONFIG_DIR,
  MANTIS_LOGIN: process.env.MANTIS_LOGIN,
  RATING_SERVICE_URL: process.env.RATING_SERVICE_URL,
  RATING_TOKEN: process.env.RATING_TOKEN,
  VERCEL: process.env.VERCEL,
}
const originalFetch = globalThis.fetch
let publishRating: typeof import('../src/lib/publish-rating').publishRating
let saveRatingTokenAction: typeof import('../src/lib/publish-rating').saveRatingTokenAction

before(async () => {
  process.env.DATABASE_URL = databaseUrl
  process.env.MANTIS_CONFIG_DIR = configDirectory
  process.env.MANTIS_LOGIN = ''
  process.env.RATING_SERVICE_URL = 'https://rating.example.test'
  process.env.RATING_TOKEN = 'first-test-token'
  delete process.env.VERCEL

  writeFileSync(path.join(temporaryDirectory, 'rating.db'), '')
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

  ;({ publishRating, saveRatingTokenAction } = await import('../src/lib/publish-rating'))
  await prisma.$connect()
})

after(async () => {
  await prisma.$disconnect()
  globalThis.fetch = originalFetch
  for (const [key, value] of Object.entries(originalEnvironment)) {
    if (value === undefined) delete process.env[key]
    else process.env[key] = value
  }
  rmSync(temporaryDirectory, { recursive: true, force: true })
})

test('preserves pending payload after 401 or 403 and retries it once with the corrected token', async () => {
  for (const unauthorizedStatus of [401, 403]) {
    const player = await prisma.player.create({
      data: { firstName: 'Ada', lastName: 'Lovelace', udeId: `${unauthorizedStatus}3456789` },
    })
    const tournament = await prisma.tournament.create({
      data: {
        name: `Rating authorization ${unauthorizedStatus} test`,
        gameId: 1,
        progress: 'FINISHED',
        ratingTier: 'Local',
        enrollments: { create: { playerId: player.id } },
      },
    })
    const requests: Array<{ authorization: string | null; body: string }> = []
    globalThis.fetch = async (_input, init) => {
      requests.push({
        authorization: new Headers(init?.headers).get('authorization'),
        body: String(init?.body),
      })
      return requests.length === 1
        ? new Response('Unauthorized', { status: unauthorizedStatus })
        : new Response(JSON.stringify({ revision: 1 }), {
            status: 200,
            headers: { 'content-type': 'application/json' },
          })
    }
    assert.deepEqual(await saveRatingTokenAction('first-test-token'), { ok: true })

    const form = new FormData()
    form.set('tier', 'Local')
    form.set('date', '2024-06-10')
    await assert.rejects(publishRating(tournament.id, form), /NEXT_REDIRECT/)

    const afterUnauthorized = await prisma.tournament.findUniqueOrThrow({
      where: { id: tournament.id },
    })
    assert.equal(requests.length, 1)
    assert.equal(afterUnauthorized.ratingPending, requests[0].body)
    assert.equal(afterUnauthorized.ratingRevision, 0)
    assert.equal(requests[0].authorization, 'Bearer first-test-token')

    assert.deepEqual(await saveRatingTokenAction('corrected-test-token'), { ok: true })
    await assert.rejects(publishRating(tournament.id, new FormData()), /NEXT_REDIRECT/)

    const afterRetry = await prisma.tournament.findUniqueOrThrow({
      where: { id: tournament.id },
    })
    assert.equal(requests.length, 2)
    assert.equal(requests[1].authorization, 'Bearer corrected-test-token')
    assert.equal(requests[1].body, requests[0].body)
    assert.equal(afterRetry.ratingPending, null)
    assert.equal(afterRetry.ratingRevision, 1)

    await prisma.enrollment.deleteMany({ where: { tournamentId: tournament.id } })
    await prisma.tournament.delete({ where: { id: tournament.id } })
    await prisma.player.delete({ where: { id: player.id } })
  }
})

test('publishes a finished legacy tournament after selecting its missing category', async () => {
  const player = await prisma.player.create({
    data: { firstName: 'Grace', lastName: 'Hopper', udeId: '5678901234' },
  })
  const tournament = await prisma.tournament.create({
    data: {
      name: 'Legacy tournament without category',
      gameId: 1,
      progress: 'FINISHED',
      enrollments: { create: { playerId: player.id } },
    },
  })
  const requests: string[] = []
  globalThis.fetch = async (_input, init) => {
    requests.push(String(init?.body))
    return new Response(JSON.stringify({ revision: 1 }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    })
  }

  assert.deepEqual(await saveRatingTokenAction('legacy-category-test-token'), { ok: true })
  const form = new FormData()
  form.set('tier', 'Local')
  form.set('date', '2024-06-10')
  await assert.rejects(publishRating(tournament.id, form), /NEXT_REDIRECT/)

  assert.equal(requests.length, 1)
  assert.equal(JSON.parse(requests[0]).tier, 'Local')
  const saved = await prisma.tournament.findUniqueOrThrow({ where: { id: tournament.id } })
  assert.equal(saved.ratingTier, 'Local')

  await prisma.enrollment.deleteMany({ where: { tournamentId: tournament.id } })
  await prisma.tournament.delete({ where: { id: tournament.id } })
  await prisma.player.delete({ where: { id: player.id } })
})

test('publishes to the public rating service when no URL is configured', async () => {
  const previousUrl = process.env.RATING_SERVICE_URL
  const previousFetch = globalThis.fetch
  delete process.env.RATING_SERVICE_URL

  const player = await prisma.player.create({
    data: { firstName: 'Katherine', lastName: 'Johnson', udeId: '6789012345' },
  })
  const tournament = await prisma.tournament.create({
    data: {
      name: 'Rating URL fallback test',
      gameId: 1,
      progress: 'FINISHED',
      ratingTier: 'Local',
      enrollments: { create: { playerId: player.id } },
    },
  })
  let requestUrl: string | null = null
  globalThis.fetch = async (input) => {
    requestUrl = String(input)
    return new Response(JSON.stringify({ revision: 1 }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    })
  }

  try {
    await saveRatingTokenAction('url-fallback-test-token')
    const form = new FormData()
    form.set('date', '2024-06-10')
    await assert.rejects(publishRating(tournament.id, form), /NEXT_REDIRECT/)
    assert.equal(requestUrl, 'https://mantis-classifica.mantis-circuito.workers.dev/tournaments')
  } finally {
    globalThis.fetch = previousFetch
    if (previousUrl === undefined) delete process.env.RATING_SERVICE_URL
    else process.env.RATING_SERVICE_URL = previousUrl
    await prisma.enrollment.deleteMany({ where: { tournamentId: tournament.id } })
    await prisma.tournament.delete({ where: { id: tournament.id } })
    await prisma.player.delete({ where: { id: player.id } })
  }
})
