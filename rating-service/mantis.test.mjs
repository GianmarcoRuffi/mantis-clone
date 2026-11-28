import test from 'node:test'
import assert from 'node:assert/strict'
import {
  writeFileSync,
  mkdtempSync,
  cpSync,
  symlinkSync,
  rmSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { execFileSync, spawn } from 'node:child_process'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { PrismaClient } from '@prisma/client'
import { chromium } from 'playwright'
import { fixture } from './fixture.mjs'

test('chiusura offline, risposta persa, retry e rettifica', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'mantis-rating-'))
  const env = {
    ...process.env,
    DATABASE_URL: 'file:' + path.join(dir, 'test.db'),
    NEXT_TELEMETRY_DISABLED: '1',
    RATING_TOKEN: process.env.MANTIS_RATING_EMULATOR_URL ? 'fixture' : 'test',
  }
  const emulator = process.env.MANTIS_RATING_EMULATOR_URL
  if (
    emulator &&
    !['127.0.0.1', 'localhost'].includes(new URL(emulator).hostname)
  )
    throw Error('Usare un emulatore locale dedicato ai test')
  const league = emulator
    ? {
        fetch: (req) =>
          fetch(
            new URL(
              new URL(req.url).pathname + new URL(req.url).search,
              emulator,
            ),
            req,
          ),
      }
    : fixture()
  let posts = 0
  const service = createServer(async (req, res) => {
    const chunks = []
    for await (const chunk of req) chunks.push(chunk)
    const response = await league.fetch(
      new Request('http://local' + req.url, {
        method: req.method,
        headers: req.headers,
        body: chunks.length ? Buffer.concat(chunks) : undefined,
      }),
    )
    if (req.method === 'POST' && ++posts === 1) {
      res.destroy()
      return
    }
    res.writeHead(response.status, {'content-type':response.headers.get('content-type')||'application/json'})
    res.end(await response.text())
  })
  let server, db, browser
  try {
    service.listen(0, '127.0.0.1')
    await once(service, 'listening')
    env.RATING_SERVICE_URL = 'http://127.0.0.1:' + service.address().port
    for (const item of [
      'package.json',
      'src',
      'next.config.mjs',
      'tsconfig.json',
      'prisma/schema.prisma',
      'prisma/migrations',
    ])
      cpSync(item, path.join(dir, item), { recursive: true })
    symlinkSync(path.resolve('node_modules'), path.join(dir, 'node_modules'))
    writeFileSync(path.join(dir, 'test.db'), '')
    execFileSync(
      path.resolve('node_modules/.bin/prisma'),
      ['migrate', 'deploy'],
      { cwd: dir, env, stdio: 'pipe' },
    )
    db = new PrismaClient({ datasourceUrl: env.DATABASE_URL })
    const players = []
    for (const firstName of ['Ada', 'Rita Maria'])
      players.push(
        await db.player.create({ data: { firstName, lastName: 'De Fixture' } }),
      )
    const [a, b] = players.map((p) => p.id)
    const codes = (await db.player.findMany()).map(player => player.udeId)
    assert.equal(new Set(codes).size, 2)
    for (const code of codes) assert.match(code, /^[0-9]{4}[A-Z][0-9]{4}$/)
    const t = await db.tournament.create({
      data: {
        name: 'Torneo prova',
        currentRound: 1,
        roundCount: 1,
        ratingTier: 'Local',
        enrollments: { create: [{ playerId: a }, { playerId: b }] },
        matches: {
          create: {
            roundNumber: 1,
            tableNumber: 1,
            player1Id: a,
            player2Id: b,
            result: 'P1_WIN',
            gamesWon1: 1,
          },
        },
      },
    })
    const port = createServer()
    port.listen(0, '127.0.0.1')
    await once(port, 'listening')
    const base = 'http://127.0.0.1:' + port.address().port
    await new Promise((resolve) => port.close(resolve))
    server = spawn(
      path.resolve('node_modules/.bin/next'),
      ['dev', '--webpack', '-p', new URL(base).port, '-H', '127.0.0.1'],
      { cwd: dir, env, detached: true, stdio: 'ignore' },
    )
    let ready = false
    for (let i = 0; i < 120 && !ready; i++) {
      try {
        ready = (await fetch(base)).ok
      } catch {}
      if (!ready) await new Promise((r) => setTimeout(r, 250))
    }
    assert.ok(ready)
    browser = await chromium.launch()
    const context = await browser.newContext()
    const page = await context.newPage()
    await page.goto(base + '/tournaments/' + t.id + '?tab=tournament')
    const toolbar = page.getByRole('group', { name: 'Azioni torneo e PDF' })
    const button = (name) => toolbar.getByRole('button', { name, exact: true })
    const confirmDialog = async (target) => {
      await target.getByRole('dialog').getByRole('button', { name: 'Conferma', exact: true }).click()
    }
    const clickAndConfirm = async (target, control) => {
      await control.click()
      await confirmDialog(target)
    }
    await toolbar.getByRole('link', { name: 'Scarica abbinamenti PDF' }).waitFor()
    await clickAndConfirm(page, button('Chiudi Torneo'))
    const publish = button('Invia risultati torneo alla classifica generale')
    await publish.waitFor()
    await toolbar.getByRole('link', { name: 'Scarica classifica PDF' }).waitFor()
    assert.equal(posts, 0)
    const stale = await context.newPage()
    await stale.goto(page.url())
    await stale.getByText('Altre azioni', {exact: true}).click()
    const undo = stale.getByRole('button', {name: 'Annulla ultimo round'})
    await undo.waitFor()
    await clickAndConfirm(page, publish)
    await button('Riprova invio').waitFor()
    assert.equal(await page.getByText('Annulla ultimo round', { exact: true }).count(), 0)
    await Promise.all([
      stale.waitForResponse(r => r.request().method() === 'POST'),
      clickAndConfirm(stale, undo),
    ])
    const pending = await db.tournament.findUniqueOrThrow({ where: { id: t.id } })
    assert.equal(pending.progress, 'FINISHED')
    assert.equal(pending.currentRound, 1)
    assert.ok(pending.ratingPending)
    await stale.close()
    await clickAndConfirm(page, button('Riprova invio'))
    await page.getByText('Ricevuta · revisione 1').waitFor()
    assert.equal(posts, 2)
    await button('Riapri Torneo').click()
    await clickAndConfirm(page, button('Chiudi Torneo'))
    await button('Invia rettifica alla classifica generale').waitFor()
    await db.tournament.update({ where: { id: t.id }, data: { ratingRevision: 3 } })
    await page.reload()
    await page.getByLabel('Categoria').selectOption('Finale')
    await page.getByLabel('Data di gioco').fill('2026-08-03')
    await clickAndConfirm(page, button('Invia rettifica alla classifica generale'))
    await page.getByText('Revisione locale 3 · revisione online 1.', { exact: false }).waitFor()
    await page.reload()
    await clickAndConfirm(page, button('Conferma riconciliazione'))
    await page.getByText('Ricevuta · revisione 2').waitFor()
    assert.equal(JSON.parse((await db.tournament.findUniqueOrThrow({ where: {id: t.id} })).ratingReceipt).date, '2026-08-03')
    await page.goto(env.RATING_SERVICE_URL)
    await page.getByText('De Fixture Ada', { exact: true }).waitFor()
    await page.getByText('De Fixture Rita Maria', { exact: true }).waitFor()
    for (const code of codes) await page.getByText(code, { exact: true }).waitFor()
    await page.getByText('2515').waitFor()
  } finally {
    await browser?.close()
    if (server?.pid) {
      process.kill(-server.pid, 'SIGTERM')
      await once(server, 'exit')
    }
    await db?.$disconnect()
    service.closeAllConnections()
    service.close()
    rmSync(dir, { recursive: true, force: true })
  }
})
