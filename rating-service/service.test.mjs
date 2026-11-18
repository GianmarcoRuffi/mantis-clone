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
  await post(event('local', 1, [1]))
  const browser = await chromium.launch()
  try {
    const page = await browser.newPage()
    await page.route('http://local/**', async (route) => {
      const res = await fetch(new Request(route.request().url()))
      await route.fulfill({
        response: undefined,
        status: res.status,
        headers: Object.fromEntries(res.headers),
        body: await res.text(),
      })
    })
    await page.goto('http://local/')
    await page.getByText('Test B').waitFor()
    await page.getByLabel('Nome o ID').fill('000000000')
    await page.getByText('Cerca', { exact: true }).click()
    await page.getByText('Test A').waitFor()
    assert.equal(await page.locator('tbody tr').count(), 1)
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
        link: circuit,
      },
    ],
  }
  assert.equal((await submit('second', linked)).status, 200)
  assert.deepEqual(
    (await ratings()).map((r) => r.position),
    [1, 1],
  )
  assert.ok(
    (await ratings()).some((r) => r.id === '0123456789' && r.rating === 2500),
  )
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
})
