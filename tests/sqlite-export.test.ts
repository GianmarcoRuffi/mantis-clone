import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { after, test } from 'node:test'
import { createVerifiedSqliteBackup } from '../src/lib/sqlite-export'

const temporaryDirectory = mkdtempSync(path.join(tmpdir(), 'mantis-sqlite-export-'))

after(() => {
  rmSync(temporaryDirectory, { recursive: true, force: true })
})

test('createVerifiedSqliteBackup copies data and verifies SQLite integrity', async () => {
  const sourcePath = path.join(temporaryDirectory, 'source.db')
  const targetPath = path.join(temporaryDirectory, 'backup.db')
  const source = new DatabaseSync(sourcePath)
  source.exec(`
    PRAGMA foreign_keys = ON;
    CREATE TABLE players (id INTEGER PRIMARY KEY, name TEXT NOT NULL);
    CREATE TABLE entries (
      id INTEGER PRIMARY KEY,
      player_id INTEGER NOT NULL REFERENCES players(id),
      value TEXT NOT NULL
    );
  `)
  source.prepare('INSERT INTO players (id, name) VALUES (?, ?)').run(1, 'Ada Lovelace')
  source.prepare('INSERT INTO entries (player_id, value) VALUES (?, ?)').run(1, 'record')
  source.close()

  await createVerifiedSqliteBackup(`file:${sourcePath}`, targetPath)

  const backup = new DatabaseSync(targetPath, { readOnly: true })
  try {
    assert.equal(
      backup.prepare('SELECT value FROM entries WHERE player_id = ?').get(1)?.value,
      'record',
    )
    assert.equal(backup.prepare('PRAGMA integrity_check').get()?.integrity_check, 'ok')
    assert.deepEqual(backup.prepare('PRAGMA foreign_key_check').all(), [])
  } finally {
    backup.close()
  }
})

test('createVerifiedSqliteBackup rejects non-SQLite database URLs', async () => {
  const targetPath = path.join(temporaryDirectory, 'not-created.db')

  await assert.rejects(
    createVerifiedSqliteBackup('postgresql://example:example@localhost/mantis', targetPath),
    /solo per database SQLite/,
  )
  assert.equal(existsSync(targetPath), false)
})
