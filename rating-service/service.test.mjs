import { test } from 'node:test'
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { fixture } from './fixture.mjs'

test('invio tardivo, doppio invio, rollback e rettifica', async () => {
  const { event, post, ratings } = fixture()
  const sat = event('sat', 1, [1, 1]),
    sun = event('sun', 2, [0])
  assert.equal((await post(sat, 'bad')).status, 401)
  await post(sun)
  for (const r of await Promise.all([post(sat), post(sat)]))
    assert.deepEqual(await r.json(), { revision: 1 })
  assert.deepEqual(
    (await ratings()).map((r) => r.rating),
    [2514, 2486],
  )
  assert.equal(
    (await post({ ...sat, matches: [['A', 'B', 3]], base: 1 })).status,
    422,
  )
  assert.equal((await post({ ...sat, matches: [] })).status, 409)
  await post({
    ...sat,
    base: 1,
    matches: [
      ['A', 'B', 1],
      ['A', 'B', 0],
    ],
  })
  assert.equal((await ratings())[0].name, 'Test B')
  assert.equal((await ratings())[0].rating, 2515)
})
test('pagina pubblica e ricerca per ID', async () => {
  const { fetch, event, post } = fixture()
  const browser = await chromium.launch()
  try {
    const page = await browser.newPage({ viewport: { width: 320, height: 740 } })
    let failNextLoad = false
    await page.route('http://local/**', async (route) => {
      const url = new URL(route.request().url())
      if (failNextLoad && url.pathname === '/ratings') {
        failNextLoad = false
        return route.abort()
      }
      const res = await fetch(new Request(url))
      await route.fulfill({
        status: res.status,
        headers: Object.fromEntries(res.headers),
        body: await res.text(),
      })
    })
    await page.goto('http://local/')
    await page.getByText('Giocatori Goat Format', { exact: true }).waitFor()
    await page.getByText('Nessun torneo pubblicato').waitFor()

    const tournament = event('local', 1, [1])
    tournament.players.push(
      { local: 'C', name: 'Alessandra Romano De Santis' },
      ...Array.from({ length: 49 }, (_, i) => ({
        local: 'extra' + i,
        name: 'Fixture ' + i,
        official: String(100000000 + i),
      })),
    )
    assert.equal((await post(tournament)).status, 200)
    const circuitPlayer = (await (await fetch(new Request('http://local/ratings'))).json())
      .find(({ name }) => name.startsWith('Alessandra'))
    failNextLoad = true
    await page.reload()
    await page.getByRole('button', { name: 'Riprova' }).click()
    await page.getByText(circuitPlayer.id, { exact: true }).filter({ visible: true }).waitFor()
    assert.ok(await page.evaluate(() =>
      document.documentElement.scrollWidth === window.innerWidth
    ), 'La pagina mobile deve contenere anche gli ID lunghi')

    await page.getByRole('link', { name: '3', exact: true }).click()
    await page.waitForURL('**/#3')
    await page.reload()
    await page.locator('[aria-current="page"]').filter({ hasText: /^3$/ }).waitFor()
    await page.locator('tbody tr').first().waitFor()
    assert.ok(await page.locator('tbody tr').evaluateAll(rows =>
      rows.length > 0 && rows.at(-1).getBoundingClientRect().bottom <= innerHeight
    ))

    await page.getByLabel('Nome o ID').fill('000000001')
    await page.getByRole('button', { name: 'Cerca', exact: true }).click()
    await page.getByText('Test B').waitFor()
    assert.equal(await page.locator('tbody tr').count(), 1)
    assert.equal(new URL(page.url()).hash, '#1')

    await page.getByLabel('Nome o ID').fill('NessunGiocatoreConQuestoNome')
    await page.getByRole('button', { name: 'Cerca', exact: true }).click()
    await page.getByRole('link', { name: /Azzera ricerca/ }).click()
    await page.getByText('Test A').waitFor()
    assert.equal(new URL(page.url()).searchParams.has('q'), false)
  } finally {
    await browser.close()
  }
})

test('ID temporanei, omonimi e successivo collegamento ufficiale', async () => {
  const { fetch, event, ratings } = fixture()
  const submit = (owner, e) =>
    fetch(
      new Request('http://local/tournaments', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + owner },
        body: JSON.stringify(e),
      }),
    )
  const roster = () => [{ local: 'same', name: 'Giocatore', official: null }]
  const first = { ...event('first', 1, []), players: roster() }
  assert.equal((await submit('test', first)).status, 200)
  const circuit = (await ratings())[0].id
  assert.match(circuit, /^\d{4}[A-Z]\d{4}$/)
  const second = { ...event('second', 2, []), players: roster() }
  assert.equal((await submit('second', second)).status, 200)
  assert.equal((await ratings()).length, 2)
  const linked = {
    ...event('third', 3, []),
    players: [
      {
        local: 'else',
        name: 'Giocatore',
        official: '0123456789',
        link: circuit.toLowerCase(),
      },
    ],
  }
  assert.equal((await submit('second', linked)).status, 200)
  assert.deepEqual(
    (await ratings()).map((r) => r.position),
    [1, 2],
  )
  assert.ok(
    (await ratings()).some((r) => r.id === '0123456789' && r.rating === 2500),
  )
})

test('i vecchi UUID del circuito cambiano formato e restano collegabili', async () => {
  const { db, event, post, ratings, reopen } = fixture()
  const tournament = event('before-upgrade', 1, [1])
  tournament.players = tournament.players.map(({ local, name }) => ({ local, name }))
  assert.equal((await post(tournament)).status, 200)
  const { key } = db.prepare("SELECT key FROM players WHERE name='Test A'").get()
  db.prepare('DELETE FROM aliases WHERE alias=(SELECT id FROM players WHERE key=?)').run(key)
  db.prepare('UPDATE players SET id=key WHERE key=?').run(key)

  reopen()
  const [first] = await ratings()
  assert.match(first.id, /^\d{4}[A-Z]\d{4}$/)
  assert.equal(first.rating, 2515)
  reopen()
  assert.deepEqual((await ratings())[0], first)

  const followUp = event('after-upgrade', 2, [])
  followUp.players = [{ local: 'linked', name: 'Test A', link: key }]
  assert.equal((await post(followUp, 'second')).status, 200)
  assert.deepEqual((await ratings())[0], first)
  assert.equal((await ratings()).length, 2)
})

test('il codice temporaneo locale diventa pubblico e una collisione non unisce due profili', async () => {
  const { event, post, ratings } = fixture()
  const first = {
    ...event('shared-id', 1, []),
    players: [{ local: 'a', name: 'Giocatore A', temporary: '2601X9149' }],
  }
  assert.equal((await post(first)).status, 200)
  assert.equal((await ratings())[0].id, '2601X9149')

  const collision = {
    ...event('collision', 2, []),
    players: [{ local: 'b', name: 'Giocatore B', temporary: '2601x9149' }],
  }
  const rejected = await post(collision, 'second')
  assert.equal(rejected.status, 422)
  assert.equal(await rejected.text(), 'temporary-ude-conflict')
  assert.equal((await ratings()).length, 1)

  collision.players[0].temporary = '3027Y1024'
  assert.equal((await post(collision, 'second')).status, 200)
  assert.deepEqual((await ratings()).map(player => player.id), ['2601X9149', '3027Y1024'])
})

test('i nomi storici sono ricercabili ed esportati senza il separatore tra cognome e nome', async () => {
  const { event, post, fetch } = fixture()
  const tournament = event('historical-names', 1, [])
  tournament.players = [{ local: 'historical', name: 'Rossi-Bianchi - Ada Maria' }]
  assert.equal((await post(tournament)).status, 200)

  const { rows, total } = await (await fetch(new Request(
    'http://local/ratings?pageSize=10&q=Rossi-Bianchi+Ada+Maria',
  ))).json()
  assert.equal(total, 1)
  assert.equal(rows[0].name, 'Rossi-Bianchi Ada Maria')
  const exported = await (await fetch(new Request('http://local/ratings/export'))).json()
  assert.deepEqual(exported, rows)
})

test('paginazione e posizione globale dopo la ricerca', async () => {
  const { post, event, fetch } = fixture()
  const players = Array.from({ length: 55 }, (_, i) => ({
    name: 'Fixture ' + i,
    local: String(i),
    official: String(100000000 + i),
  }))
  await post({ ...event('large', 1, []), players, matches: [['0', '1', 1]] })
  const read = async (query) =>
    (await fetch(new Request('http://local/ratings?' + query))).json()
  assert.equal((await read('page=2')).length, 5)
  assert.equal((await read('q=100000001'))[0].position, 55)
  const filtered = await read('q=Fixture&page=3&pageSize=10')
  assert.equal(filtered.total, 55)
  assert.deepEqual(filtered.rows.map(row => row.position), [21,22,23,24,25,26,27,28,29,30])
  assert.deepEqual(await read('page=99&pageSize=10'), {rows: [],total:55})
  const full = await (await fetch(new Request('http://local/ratings/export?q=Fixture+0'))).json()
  assert.equal(full.length, 55)
})

test('le vittorie risolvono i pari rating e sono ricostruite per i tornei esistenti', async () => {
  const { db, event, post, ratings, reopen } = fixture()
  const tournament = { ...event('tied', 1, [1, 0]), tier: 'Local' }
  tournament.players.push({ local: 'C', name: 'Alfa', official: '0123456789' })
  assert.equal((await post(tournament)).status, 200)
  const expected = [[1,'Test A',2500], [2,'Test B',2500], [3,'Alfa',2500]]
  const ordered = async () => (await ratings()).map(row => [row.position,row.name,row.rating])
  assert.deepEqual(await ordered(), expected)
  db.exec('ALTER TABLE entries DROP COLUMN wins; ALTER TABLE players DROP COLUMN wins;')
  reopen()
  assert.deepEqual(await ordered(), expected)
  assert.equal((await post({ ...tournament, base: 1, matches: [['A','B',0.5]] })).status, 200)
  assert.deepEqual(await ordered(), [[1,'Alfa',2500], [2,'Test A',2500], [3,'Test B',2500]])
})

test('ordina per giorno e ID anche dopo aggiornamento di un archivio con orari', async () => {
  const f = fixture()
  const late = { ...f.event('a', 1, Array(8).fill(1)), date: '2026-01-01T23:00:00.000Z' }
  const early = { ...f.event('z', 1, Array(8).fill(0)), date: '2026-01-01' }
  for (const e of [early, late]) assert.equal((await f.post(e)).status, 200)
  const expected = await f.ratings()
  assert.deepEqual(f.db.prepare('SELECT id FROM events ORDER BY date,id').all().map(e => e.id), ['a','z'])
  // Replay the two events in the old, time-based order before simulating migration.
  assert.equal((await f.post({ ...early, base: 1, date: '2025-12-31' })).status, 200)
  assert.notDeepEqual(await f.ratings(), expected)
  f.db.prepare('UPDATE events SET date=? WHERE id=?').run(late.date, late.id)
  f.db.prepare('UPDATE events SET date=? WHERE id=?').run('2026-01-01T01:00:00.000Z', early.id)
  f.reopen()
  assert.deepEqual(await f.ratings(), expected)
  assert.deepEqual(await (await f.post(late)).json(), {revision: 1})
  assert.equal((await f.post({...early, date: '2026-02-30'})).status, 422)
})
