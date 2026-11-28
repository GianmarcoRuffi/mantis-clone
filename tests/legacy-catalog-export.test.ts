import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { tmpdir } from 'node:os'
import test from 'node:test'

import {
  exportLegacyCatalog,
  mapLegacyCatalog,
  serializeLegacyCatalog,
  type LegacyTournamentRow,
} from '../prisma/legacy-catalog-export'
import { parseCatalog } from '../src/lib/catalog-format'

test('maps legacy player and tournament rows into an allowlisted catalog', () => {
  const player = {
    firstName: 'Ada',
    lastName: 'Lovelace',
    udeId: '123456789012',
    address: 'Private address',
    email: 'private@example.test',
  }
  const tournament: LegacyTournamentRow = {
    TournamentID: 'legacy-17',
    TournamentName: 'Regional Milano',
    TournamentDate: '12/7/2024',
    TournamentTypeID: '1',
    Format: '0',
    Game: '',
    ActiveRound: '0',
    Location: 'Milano',
    OrganizerID: 'private organizer',
    SanctionID: 'private sanction',
  }

  const catalog = mapLegacyCatalog([player], [tournament])

  assert.deepEqual(parseCatalog(catalog), catalog)
  assert.deepEqual(catalog.players, [
    { firstName: 'Ada', lastName: 'Lovelace', udeId: '123456789012' },
  ])
  assert.deepEqual(catalog.tournaments, [
    {
      sourceId: 'legacy-17',
      name: 'Regional Milano',
      date: '2024-12-07',
      type: 'SWISS',
      format: 'CONSTRUCTED',
      gameId: 1,
      roundCount: 4,
      location: 'Milano',
    },
  ])
  assert.deepEqual(parseCatalog(JSON.parse(serializeLegacyCatalog([player], [tournament]))), catalog)
})

test('maps both legacy elimination types, formats, games, and active rounds', () => {
  const catalog = mapLegacyCatalog([], [
    {
      TournamentID: 'legacy-18',
      TournamentName: 'Sealed Event',
      TournamentDate: '2/3/2024',
      TournamentTypeID: '3',
      Format: '2',
      Game: 'VS',
      ActiveRound: '5',
    },
    {
      TournamentID: 'legacy-19',
      TournamentName: 'Constructed Bracket',
      TournamentDate: '2/4/2024',
      TournamentTypeID: '2',
      Format: '1',
      Game: 'YU',
      ActiveRound: '4',
    },
  ])

  assert.deepEqual(catalog.tournaments, [
    {
      sourceId: 'legacy-18',
      name: 'Sealed Event',
      date: '2024-02-03',
      type: 'SINGLE_ELIM',
      format: 'SEALED',
      gameId: 2,
      roundCount: 5,
    },
    {
      sourceId: 'legacy-19',
      name: 'Constructed Bracket',
      date: '2024-02-04',
      type: 'SINGLE_ELIM',
      format: 'CONSTRUCTED',
      gameId: 1,
      roundCount: 4,
    },
  ])
})

test('rejects duplicate tournament source IDs and unsupported legacy values', () => {
  const tournament: LegacyTournamentRow = {
    TournamentID: 'duplicate',
    TournamentName: 'Tournament',
    TournamentDate: '1/2/2024',
    TournamentTypeID: '1',
    Format: '1',
    Game: 'YU',
    ActiveRound: '5',
  }

  assert.throws(() => mapLegacyCatalog([], [tournament, tournament]), /duplicat/i)
  assert.throws(
    () => mapLegacyCatalog([], [{ ...tournament, TournamentTypeID: '6' }]),
    /supportat/i,
  )
  assert.throws(
    () => mapLegacyCatalog([], [{ ...tournament, TournamentDate: '2/31/2024' }]),
    /date/i,
  )
})

test('rejects catalogs larger than the importer upload limit', () => {
  const largePlayer = {
    firstName: 'A'.repeat(5 * 1024 * 1024),
    lastName: 'Lovelace',
    udeId: null,
  }

  assert.throws(() => serializeLegacyCatalog([largePlayer], []), /5 MiB/)
})

test('writes validated output to the requested path and protects the MDB source', async t => {
  const directory = mkdtempSync(path.join(tmpdir(), 'mantis-legacy-catalog-'))
  t.after(() => rmSync(directory, { recursive: true, force: true }))

  const sourcePath = path.join(directory, 'Mantis.mdb')
  const outputPath = path.join(directory, 'mantis-catalog-v1.json')
  const sourceBytes = Buffer.from('synthetic MDB source')
  writeFileSync(sourcePath, sourceBytes)

  const row = {
    TournamentID: 'legacy-20',
    TournamentName: 'Regional Milano',
    TournamentDate: '6/10/2024',
    TournamentTypeID: '1',
    Format: '1',
    Game: 'YU',
    ActiveRound: '5',
    Location: 'Milano',
  }
  const reader = {
    loadPlayersFromMdb: async () => [
      { firstName: 'Ada', lastName: 'Lovelace', udeId: '123456789012' },
    ],
    exportMdbTable: async (_source: string, table: string) => {
      assert.equal(table, 'Tournament')
      return {
        headers: [
          'TournamentID',
          'TournamentName',
          'TournamentDate',
          'TournamentTypeID',
          'Format',
          'Game',
          'ActiveRound',
          'Location',
        ],
        rows: [row],
      }
    },
  }

  await exportLegacyCatalog(sourcePath, outputPath, reader)
  assert.deepEqual(parseCatalog(JSON.parse(readFileSync(outputPath, 'utf8'))), {
    version: 1,
    players: [{ firstName: 'Ada', lastName: 'Lovelace', udeId: '123456789012' }],
    tournaments: [
      {
        sourceId: 'legacy-20',
        name: 'Regional Milano',
        date: '2024-06-10',
        type: 'SWISS',
        format: 'CONSTRUCTED',
        gameId: 1,
        roundCount: 5,
        location: 'Milano',
      },
    ],
  })

  await assert.rejects(
    exportLegacyCatalog(sourcePath, sourcePath, reader),
    /non può sovrascrivere/i,
  )
  assert.deepEqual(readFileSync(sourcePath), sourceBytes)
})
