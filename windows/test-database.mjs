import assert from 'node:assert/strict'
import { copyFileSync, mkdtempSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { prepareDatabase } from './database.mjs'

const payload = path.resolve(process.argv[2] || 'build/windows/payload')
const temp = mkdtempSync(path.join(os.tmpdir(), 'Mantis Città '))
const db = path.join(temp, 'data', 'mantis.db')
const backups = path.join(temp, 'backup')
const cli = path.join(payload, 'tools/node_modules/prisma/build/index.js')
const schema = path.join(payload, 'prisma/schema.prisma')
const prepare = schema => prepareDatabase({ database: db, backups, cli, schema })
// Build a fixture from the exact SQL files distributed in the installer.
function copySchema(destination) {
  const history = path.join(destination, 'migrations')
  mkdirSync(history, { recursive: true })
  copyFileSync(schema, path.join(destination, 'schema.prisma'))
  const installed = path.join(path.dirname(schema), 'migrations')
  for (const entry of readdirSync(installed, { withFileTypes: true })) {
    const dest = path.join(history, entry.name)
    if (entry.isDirectory()) {
      mkdirSync(dest)
      copyFileSync(path.join(installed, entry.name, 'migration.sql'), path.join(dest, 'migration.sql'))
    } else {
      copyFileSync(path.join(installed, entry.name), dest)
    }
  }
}
try {
  const previous = path.join(temp, 'precedente')
  copySchema(previous)
  const history = path.join(previous, 'migrations')
  const lastReleased = '20261118170000_random_circuit_ude_ids'
  const upgrade = readdirSync(history, { withFileTypes: true })
    .filter(d => d.isDirectory() && d.name > lastReleased).map(d => d.name)
  assert.ok(upgrade.length > 0)
  for (const name of upgrade) rmSync(path.join(history, name), { recursive: true })
  await prepare(path.join(previous, 'schema.prisma'))
  const old = new DatabaseSync(db)
  old.exec("INSERT INTO Player (id, firstName, lastName, updatedAt) VALUES ('test', 'Ada', 'Test', CURRENT_TIMESTAMP)")
  const priorId = old.prepare('SELECT udeId FROM Player').get().udeId
  old.close()
  await prepare(schema)
  await prepare(schema)
  const files = readdirSync(backups)
  assert.equal(files.length, 1)
  const restored = new DatabaseSync(path.join(backups, files[0]), { readOnly: true })
  assert.equal(restored.prepare('SELECT udeId FROM Player').get().udeId, priorId)
  const applied = 'SELECT count(*) AS n FROM _prisma_migrations WHERE migration_name=? AND finished_at IS NOT NULL'
  for (const name of upgrade) assert.equal(restored.prepare(applied).get(name).n, 0)
  restored.close()
  await assert.rejects(prepare(path.join(previous, 'schema.prisma')), /incompatibile/)
  // A failed deployment must report a readable, pre-migration backup.
  const broken = path.join(temp, 'invalida')
  copySchema(broken)
  const invalidMigration = path.join(broken, 'migrations', '99999999999999_error')
  mkdirSync(invalidMigration)
  writeFileSync(path.join(invalidMigration, 'migration.sql'), 'INVALID SQL;')
  await assert.rejects(prepare(path.join(broken, 'schema.prisma')), /Backup verificato:/)
  const saved = readdirSync(backups).filter(name => name !== files[0])
  assert.equal(saved.length, 1)
  const safe = new DatabaseSync(path.join(backups, saved[0]), { readOnly: true })
  assert.equal(safe.prepare('SELECT firstName FROM Player').get().firstName, 'Ada')
  safe.close()
  rmSync(db)
  copyFileSync(path.join(backups, files[0]), db)
  await prepare(schema)
  const current = new DatabaseSync(db)
  assert.equal(current.prepare('SELECT firstName FROM Player').get().firstName, 'Ada')
  for (const name of upgrade) assert.equal(current.prepare(applied).get(name).n, 1)
  current.close()
  console.log('OK aggiornamento, riavvio, rifiuto downgrade e ripristino da backup')
} finally { rmSync(temp, { recursive: true, force: true }) }
