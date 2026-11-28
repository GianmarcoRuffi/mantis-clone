// Run only against an empty, disposable installation and a local mock circuit.
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { chromium } from 'playwright-core'

const [url, mode, ratingPort] = process.argv.slice(2)
assert.equal(new URL(url).hostname, '127.0.0.1')
const browser = await chromium.launch(process.env.MANTIS_TEST_BROWSER ? { executablePath: process.env.MANTIS_TEST_BROWSER } : {})
const page = await browser.newPage()
page.setDefaultTimeout(20000)
page.on('dialog', dialog => dialog.accept())
const requests = []
const service = createServer(async (req, res) => {
  let body = ''
  for await (const chunk of req) body += chunk
  requests.push({ body, auth: req.headers.authorization, path: req.url })
  if (requests.length === 1) { req.socket.destroy(); return }
  res.writeHead(200, { 'Content-Type': 'application/json' })
  res.end(JSON.stringify({ revision: 1 }))
})
const name = 'Torneo Città – prova Windows'
try {
  if (mode === 'persist') {
    await page.goto(url + '/tournaments')
    await page.getByRole('row').filter({ hasText: name }).getByRole('link', { name: 'Gestisci' }).click()
    await page.getByRole('button', { name: 'Riapri Torneo' }).waitFor()
    console.log('OK torneo chiuso conservato dopo il riavvio')
  } else {
    assert.equal(mode, 'create')
    await new Promise((resolve, reject) => service.once('error', reject).listen(Number(ratingPort), '127.0.0.1', resolve))
    await page.goto(url + '/tournaments/new')
    await page.locator('[name=name]').fill(name)
    await page.locator('[name=gameId]').selectOption('1')
    await page.locator('[name=roundCountMode]').selectOption('MANUAL')
    await page.locator('[name=roundCount]').fill('1')
    await page.locator('form button').click()
    await page.waitForURL(/\/tournaments\/c[a-z0-9]+/)
    const tournament = page.url().split('?')[0]
    for (const first of ['Ada', 'René']) {
      await page.goto(tournament + '?tab=players')
      await page.locator('[name=firstName]').fill(first)
      await page.locator('[name=lastName]').fill('Prova')
      await page.locator('form').filter({ has: page.locator('[name=firstName]') }).locator('button').click()
      await page.getByRole('listitem').filter({ hasText: 'Prova ' + first }).waitFor()
    }
    assert.equal(await page.getByRole('link', { name: 'Stampa elenco iscritti PDF' }).count(), 1)
    const rosterPdf = await page.request.get(tournament + '/pdf?type=roster')
    assert.equal(rosterPdf.status(), 200)
    assert.equal((await rosterPdf.body()).subarray(0, 5).toString(), '%PDF-')
    await page.locator('[aria-label="Durata timer minuti"]').fill('1')
    await page.getByRole('button', { name: 'Play timer' }).click()
    await page.waitForURL(/\/timer\?/)
    assert.equal(await page.getByLabel('Tempo rimanente').textContent(), '01:00')
    assert.equal(await page.getByRole('link', { name: 'Torna al torneo' }).count(), 1)
    await page.getByRole('link', { name: 'Torna al torneo' }).click()
    await page.waitForURL(tournament)
    await page.addInitScript(() => {
      window.__timerBeepCount = 0
      class FakeOscillator {
        frequency = { value: 0, setValueAtTime() {} }
        onended = null
        connect() {}
        start() { window.__timerBeepCount += 1 }
        stop() { this.onended?.() }
      }
      class FakeGain {
        gain = { value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {} }
        connect() {}
      }
      class FakeAudioContext {
        currentTime = 0
        destination = {}
        state = 'running'
        createOscillator() { return new FakeOscillator() }
        createGain() { return new FakeGain() }
        resume() { return Promise.resolve() }
        close() { return Promise.resolve() }
      }
      Object.defineProperty(window, 'AudioContext', { configurable: true, value: FakeAudioContext })
    })
    const timerId = new URL(tournament).pathname.split('/').at(-1)
    const endsAt = Date.now() + 5000
    const invalidTimer = await page.request.get(`${url}/timer?tournamentId=${timerId}&tournamentId=${timerId}&endsAt=${endsAt}`)
    assert.equal(invalidTimer.status(), 404)
    await page.goto(`${url}/timer?tournamentId=${timerId}&endsAt=${endsAt}`)
    await page.getByText('Tempo scaduto').waitFor()
    await page.waitForFunction(() => window.__timerBeepCount === 1)
    assert.equal(await page.evaluate(() => window.__timerBeepCount), 1)
    await page.goto(tournament)
    await page.getByRole('button', { name: 'Abbina round 1' }).click()
    await page.getByRole('button', { name: /^Seleziona tavolo 1/ }).first().click()
    await page.locator('[name=winnerId]').first().click()
    await page.getByRole('link', { name: 'Scarica classifica PDF' }).waitFor()
    for (const type of ['pairings', 'standings']) {
      const pdf = await page.request.get(tournament + '/pdf?type=' + type + '&round=1')
      assert.equal(pdf.status(), 200)
      assert.equal((await pdf.body()).subarray(0, 5).toString(), '%PDF-')
    }
    await page.getByRole('button', { name: 'Chiudi Torneo' }).click()
    const publish = page.getByRole('button', { name: /Invia risultati torneo/ })
    await publish.waitFor()
    assert.equal(requests.length, 0)
    await publish.click()
    await page.getByRole('button', { name: 'Riprova invio' }).click()
    await page.getByRole('button', { name: /Invia rettifica/ }).waitFor()
    assert.equal(requests.length, 2)
    assert.deepEqual(requests[0], requests[1])
    assert.equal(requests[0].auth, 'Bearer fixture')
    assert.equal(requests[0].path, '/tournaments')
    console.log('OK iscrizioni, roster PDF, timer, Swiss, risultato, PDF, invio esplicito e retry')
  }
} finally {
  await browser.close()
  service.close()
}
