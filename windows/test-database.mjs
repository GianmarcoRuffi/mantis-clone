import assert from 'node:assert/strict'
import { cpSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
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
try {
  const previous = path.join(temp, 'precedente')
  cpSync(path.dirname(schema), previous, { recursive: true })
  const history = path.join(previous, 'migrations')
  const last = readdirSync(history, { withFileTypes: true }).filter(d => d.isDirectory()).map(d => d.name).sort().at(-1)
  rmSync(path.join(history, last), { recursive: true })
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
  assert.equal(restored.prepare('SELECT count(*) AS n FROM _prisma_migrations WHERE migration_name=?').get(last).n, 0)
  restored.close()
  await assert.rejects(prepare(path.join(previous, 'schema.prisma')), /incompatibile/)
  const original = readFileSync(db)
  rmSync(db)
  cpSync(path.join(backups, files[0]), db)
  await prepare(schema)
  const current = new DatabaseSync(db)
  assert.equal(current.prepare('SELECT firstName FROM Player').get().firstName, 'Ada')
  current.close()
  assert.ok(original.length > 0)
  console.log('OK aggiornamento, riavvio, rifiuto downgrade e ripristino da backup')
} finally { rmSync(temp, { recursive: true, force: true }) }
