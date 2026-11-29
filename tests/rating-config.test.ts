import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { tmpdir } from 'node:os'
import test from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

import { TournamentRatingFields } from '../src/components/tournament-rating-fields'
import { getRatingToken, saveRatingToken } from '../src/lib/rating-config'

function useTemporaryConfigDirectory(t: test.TestContext) {
  const directory = mkdtempSync(path.join(tmpdir(), 'mantis-rating-config-'))
  const previous = {
    MANTIS_CONFIG_DIR: process.env.MANTIS_CONFIG_DIR,
    RATING_TOKEN: process.env.RATING_TOKEN,
    VERCEL: process.env.VERCEL,
  }
  process.env.MANTIS_CONFIG_DIR = directory
  delete process.env.RATING_TOKEN
  delete process.env.VERCEL
  t.after(() => {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key]
      else process.env[key] = value
    }
    rmSync(directory, { recursive: true, force: true })
  })
  return directory
}

test('returns null when no local token is configured', async t => {
  const directory = useTemporaryConfigDirectory(t)

  assert.equal(await getRatingToken(), null)
  assert.deepEqual(readdirSync(directory), [])
})

test('saves and rereads the token while preserving other configuration atomically', async t => {
  const directory = useTemporaryConfigDirectory(t)
  writeFileSync(
    path.join(directory, 'classifica.json'),
    JSON.stringify({ RATING_SERVICE_URL: 'https://rating.example.test', other: 'preserved' }),
  )

  await saveRatingToken(' organizer-token ')

  assert.equal(await getRatingToken(), 'organizer-token')
  assert.deepEqual(JSON.parse(readFileSync(path.join(directory, 'classifica.json'), 'utf8')), {
    RATING_SERVICE_URL: 'https://rating.example.test',
    other: 'preserved',
    RATING_TOKEN: 'organizer-token',
  })
  assert.deepEqual(readdirSync(directory), ['classifica.json'])

  writeFileSync(
    path.join(directory, 'classifica.json'),
    JSON.stringify({ RATING_TOKEN: 'replaced-token' }),
  )
  assert.equal(await getRatingToken(), 'replaced-token')
})

test('uses the environment as a local fallback and prefers the saved file', async t => {
  const directory = useTemporaryConfigDirectory(t)
  process.env.RATING_TOKEN = 'environment-token'

  assert.equal(await getRatingToken(), 'environment-token')

  writeFileSync(
    path.join(directory, 'classifica.json'),
    JSON.stringify({ RATING_TOKEN: 'file-token' }),
  )
  assert.equal(await getRatingToken(), 'file-token')
})

test('uses only the server environment and refuses client-side writes on Vercel', async t => {
  const directory = useTemporaryConfigDirectory(t)
  writeFileSync(
    path.join(directory, 'classifica.json'),
    JSON.stringify({ RATING_TOKEN: 'local-token' }),
  )
  process.env.VERCEL = '1'
  process.env.RATING_TOKEN = 'server-token'

  assert.equal(await getRatingToken(), 'server-token')
  await assert.rejects(saveRatingToken('new-token'), /server/i)
  assert.deepEqual(JSON.parse(readFileSync(path.join(directory, 'classifica.json'), 'utf8')), {
    RATING_TOKEN: 'local-token',
  })
})

test('rejects empty or oversized tokens without writing or exposing them', async t => {
  const directory = useTemporaryConfigDirectory(t)
  const oversizedToken = 'x'.repeat(513)

  await assert.rejects(saveRatingToken('  '), error => !String(error).includes('  '))
  await assert.rejects(
    saveRatingToken(oversizedToken),
    error => !String(error).includes(oversizedToken),
  )
  assert.deepEqual(readdirSync(directory), [])
})

test('Gestione dati exposes only a protected token status and never the token value', () => {
  const page = readFileSync(
    new URL('../src/app/data/page.tsx', import.meta.url),
    'utf8',
  )
  const manager = readFileSync(
    new URL('../src/app/data/data-manager.tsx', import.meta.url),
    'utf8',
  )
  const action = readFileSync(
    new URL('../src/lib/publish-rating.ts', import.meta.url),
    'utf8',
  )

  assert.match(page, /await requireStaff\(\)/)
  assert.match(manager, /tokenConfigured/)
  assert.match(manager, /type="password"/)
  assert.doesNotMatch(manager, /RATING_TOKEN/)
  assert.match(action, /saveRatingTokenAction/)
  assert.match(action, /await requireStaff\(\)/)
})

test('publication uses the saved tournament category and distinguishes result states', () => {
  const publish = readFileSync(
    new URL('../src/lib/publish-rating.ts', import.meta.url),
    'utf8',
  )
  const page = readFileSync(
    new URL('../src/app/tournaments/[id]/page.tsx', import.meta.url),
    'utf8',
  )
  const fields = readFileSync(
    new URL('../src/components/tournament-rating-fields.tsx', import.meta.url),
    'utf8',
  )

  assert.match(publish, /t\.ratingTier\?\.trim\(\)/)
  assert.match(publish, /form\.get\(['"]tier['"]\)/)
  assert.match(publish, /rating-success/)
  assert.match(publish, /rating-transmission-error/)
  assert.match(publish, /rating-token-rejected/)
  assert.match(page, /Modifica risultati classifica/)
  assert.match(page, /Risultati pubblicati con successo/)
  assert.match(fields, /type="hidden"/)
})

test('publication lets legacy tournaments choose a category when none is saved', () => {
  const markup = renderToStaticMarkup(createElement(TournamentRatingFields, {
    publication: { tier: null, date: new Date('2024-06-10T00:00:00.000Z') },
  }))

  assert.match(markup, /<select/)
  assert.match(markup, /name="tier"/)
  assert.match(markup, /Seleziona categoria/)
})
