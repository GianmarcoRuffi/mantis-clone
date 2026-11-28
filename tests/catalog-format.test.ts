import assert from 'node:assert/strict'
import test from 'node:test'
import { parseCatalog, type CatalogV1 } from '../src/lib/catalog-format'

function validCatalog(): CatalogV1 {
  return {
    version: 1,
    players: [
      { firstName: 'Ada', lastName: 'Lovelace', udeId: '123456789012' },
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

test('parseCatalog returns the supported version and only portable catalog fields', () => {
  assert.deepEqual(parseCatalog(validCatalog()), validCatalog())
})

test('parseCatalog accepts players without a UDE ID and tournaments without a location', () => {
  const catalog = validCatalog()
  catalog.players.push({ firstName: 'Katherine', lastName: 'Johnson' })
  delete catalog.tournaments[0].location

  assert.deepEqual(parseCatalog(catalog), catalog)
})

test('parseCatalog rejects unsupported versions and missing catalog arrays', () => {
  assert.throws(() => parseCatalog({ ...validCatalog(), version: 2 }))
  assert.throws(() => parseCatalog({ version: 1, players: [] }))
  assert.throws(() => parseCatalog({ version: 1, tournaments: [] }))
})

test('parseCatalog rejects empty names, source IDs, and duplicate tournament source IDs', () => {
  const emptyName = validCatalog()
  emptyName.players[0].firstName = '  '
  assert.throws(() => parseCatalog(emptyName))

  const emptySource = validCatalog()
  emptySource.tournaments[0].sourceId = ''
  assert.throws(() => parseCatalog(emptySource))

  const duplicateSource = validCatalog()
  duplicateSource.tournaments.push({ ...duplicateSource.tournaments[0] })
  assert.throws(() => parseCatalog(duplicateSource))
})

test('parseCatalog rejects impossible dates and invalid tournament values', () => {
  const invalidDate = validCatalog()
  invalidDate.tournaments[0].date = '2024-02-31'
  assert.throws(() => parseCatalog(invalidDate))

  const invalidType = validCatalog()
  invalidType.tournaments[0].type = 'UNKNOWN'
  assert.throws(() => parseCatalog(invalidType))

  const invalidRoundCount = validCatalog()
  invalidRoundCount.tournaments[0].roundCount = 1.5
  assert.throws(() => parseCatalog(invalidRoundCount))
})

test('parseCatalog rejects profile and result properties outside the allowlist', () => {
  const playerProfile = validCatalog()
  Object.assign(playerProfile.players[0], { address: 'Via Riservata 1' })
  assert.throws(() => parseCatalog(playerProfile))

  const tournamentResults = validCatalog()
  Object.assign(tournamentResults.tournaments[0], { enrollments: [], matches: [] })
  assert.throws(() => parseCatalog(tournamentResults))
})
