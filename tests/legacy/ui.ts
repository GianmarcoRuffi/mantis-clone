import assert from 'node:assert/strict'
import path from 'node:path'
import { chromium, type Page, type Locator, type Request } from 'playwright'
import type { PrismaClient } from '@prisma/client'
import { calculateStandings } from '../../src/lib/standings'
import { cases, loadFixture, loadReference, compareRows, referenceCheck,
  type Fixture, type Standing, type Check, type Difference } from './support'

type Options = { baseUrl: string; db: PrismaClient; checks: Check[]; artifacts: string; restart: () => Promise<void> }

export async function replay({ baseUrl, db, checks, artifacts, restart }: Options) {
  const browser = await chromium.launch({ headless: process.env.MANTIS_LEGACY_HEADLESS === '1' })
  const context = await browser.newContext({ viewport: { width: 1440, height: 1100 } })
  const page = await context.newPage()
  const nativeDialogs: string[] = []
  page.on('dialog', async dialog => {
    nativeDialogs.push(dialog.type())
    await dialog.accept()
  })
  page.setDefaultTimeout(30_000)
  page.setDefaultNavigationTimeout(90_000)
  const browserErrors: string[] = []
  context.on('page', p => p.on('pageerror', error => browserErrors.push(error.message)))
  page.on('pageerror', error => browserErrors.push(error.message))
  const completed: Array<{ fixture: Fixture; id: string; aliases: Map<string, string> }> = []
  let currentTournament = '*'
  let currentRound = 0
  const add = (tournament: string, round: number, layer: string, differences: Difference[], detail?: string) => {
    checks.push({ tournament, round, layer, status: differences.length ? 'FAIL' : 'PASS', differences, detail })
  }
  const consistency = (f: Fixture, round: number, layer: string, expected: Standing[], actual: Standing[]) =>
    add(f.legacyTournamentId, round, layer, compareRows(f.legacyTournamentId, round, layer, expected, actual))
  async function visit(url: string, target = page) {
    const response = await target.goto(url, { waitUntil: 'networkidle' })
    assert.ok(response?.ok(), `HTTP failure: ${url}`)
  }
  async function action(target: Page, trigger: () => Promise<unknown>) {
    await target.getByText('Salvataggio…', { exact: true }).waitFor({ state: 'detached' })
    const responsePromise = target.waitForResponse(
      r => r.request().method() === 'POST' && r.url().startsWith(baseUrl),
    )
    await trigger()
    const confirmButton = target.getByRole('button', { name: 'Conferma', exact: true })
    if (await confirmButton.count()) await confirmButton.click()
    const response = await responsePromise
    assert.ok(response.ok() || response.status() === 303, `Server action HTTP ${response.status()}`)
    await response.finished()
    await target.waitForLoadState('networkidle')
    await target.getByText('Salvataggio…', { exact: true }).waitFor({ state: 'detached' })
  }
  const formFor = (name: string, target = page): Locator => target.locator('form').filter({
    has: target.getByRole('button', { name, exact: true }),
  })
  async function readUi(f: Fixture, target = page): Promise<Standing[]> {
    const url = new URL(target.url())
    url.searchParams.set('view', 'standings')
    await visit(url.toString(), target)
    const rows = await target.getByRole('table', { name: 'Classifica', exact: true }).locator('tbody tr').evaluateAll(elements =>
      elements.map(e => Array.from(e.querySelectorAll('td'), c => c.textContent?.trim() ?? '')))
    return rows.filter(cells => cells.length === 6).map(cells => {
      const playerId = cells[1].replace(`Legacy${f.legacyTournamentId} `, '')
      assert.ok(f.players.includes(playerId), `Unexpected UI player: ${cells[1]}`)
      const values = [cells[0], ...cells.slice(2)].map(Number)
      assert.ok(values.every(Number.isSafeInteger), 'Non-integer UI standings')
      return { playerId, rank: values[0], matchPoints: values[1], tiebreaker1: values[2],
        tiebreaker2: values[3], tiebreaker3: values[4] }
    })
  }
  async function persisted(tournamentId: string, round: number, aliases: Map<string, string>): Promise<Standing[]> {
    const rows = await db.standing.findMany({ where: { tournamentId, roundNumber: round }, orderBy: { rank: 'asc' } })
    return rows.map(s => ({ playerId: aliases.get(s.playerId)!, rank: s.rank!, matchPoints: s.matchPoints,
      tiebreaker1: s.tiebreaker1, tiebreaker2: s.tiebreaker2, tiebreaker3: s.tiebreaker3 }))
  }
  async function calculated(tournamentId: string, round: number, aliases: Map<string, string>): Promise<Standing[]> {
    const enrollments = await db.enrollment.findMany({ where: { tournamentId } })
    const matches = await db.match.findMany({ where: { tournamentId, roundNumber: { lte: round } },
      orderBy: [{ roundNumber: 'asc' }, { tableNumber: 'asc' }, { id: 'asc' }] })
    return calculateStandings(enrollments.map(e => e.playerId), matches).map((s, i) => ({
      playerId: aliases.get(s.playerId)!, rank: i + 1, matchPoints: s.matchPoints,
      tiebreaker1: s.tiebreaker1, tiebreaker2: s.tiebreaker2, tiebreaker3: s.tiebreaker3,
    }))
  }
  async function verifyResults(f: Fixture, tournamentId: string, round: number, aliases: Map<string, string>, layer: string) {
    const actual = await db.match.findMany({ where: { tournamentId, roundNumber: round } })
    const expected = f.rounds[round - 1].matches
    const differences: Difference[] = []
    const diff = (player: string, field: string, e: unknown, a: unknown) =>
      differences.push({ tournament: f.legacyTournamentId, round, player, layer, field, expected: e, actual: a })
    if (actual.length !== expected.length) diff('*', 'matchCount', expected.length, actual.length)
    for (const match of expected) {
      const found = actual.filter(m => aliases.get(m.player1Id!) === match.player1Id &&
        (m.player2Id ? aliases.get(m.player2Id) : null) === match.player2Id)
      if (found.length !== 1) { diff(match.player1Id, 'pairingCount', 1, found.length); continue }
      const m = found[0]
      if (m.isBye !== match.isBye) diff(match.player1Id, 'isBye', match.isBye, m.isBye)
      const winner = m.result === 'P1_WIN' ? aliases.get(m.player1Id!) :
        m.result === 'P2_WIN' ? aliases.get(m.player2Id!) : m.result
      if (winner !== match.winnerId) diff(match.player1Id, 'winnerId', match.winnerId, winner)
      const score = match.winnerId === match.player1Id ? [1, 0] : [0, 1]
      if (m.gamesWon1 !== score[0] || m.gamesWon2 !== score[1])
        diff(match.player1Id, 'cloneGameScore', score, [m.gamesWon1, m.gamesWon2])
    }
    await visit(`${baseUrl}/tournaments/${tournamentId}?round=${round}&view=pairings`)
    const table = page.getByRole('table', { name: 'Abbinamenti', exact: true })
    for (const match of expected) {
      const row = table.getByRole('row').filter({ hasText: `Legacy${f.legacyTournamentId} ${match.player1Id}` })
      assert.equal(await row.count(), 1, 'Each player appears in exactly one pairing')
      if (match.isBye) assert.match(await row.innerText(), /BYE/)
      else assert.match(await row.innerText(), new RegExp(`Vince Legacy${f.legacyTournamentId} ${match.winnerId}`))
    }
    add(f.legacyTournamentId, round, layer, differences)
  }
  async function verifyRound(f: Fixture, tournamentId: string, round: number, aliases: Map<string, string>, phase: string, finalized = true) {
    await visit(`${baseUrl}/tournaments/${tournamentId}?round=${round}`)
    const reference = loadReference(f)
    const ui = await readUi(f)
    const stored = await persisted(tournamentId, round, aliases)
    const calc = await calculated(tournamentId, round, aliases)
    for (const [layer, rows] of [['calculation', calc], ...(finalized ? [['stored', stored] as const] : []), ['ui', ui]] as const)
      checks.push(referenceCheck(f, reference, round, `${phase}/${layer}`, rows))
    if (finalized) consistency(f, round, `${phase}/stored-v-calculation`, calc, stored)
    else assert.equal(stored.length, 0, 'Completed round is persisted only on advance or tournament close')
    consistency(f, round, `${phase}/ui-v-calculation`, calc, ui)
    await verifyResults(f, tournamentId, round, aliases, `${phase}/results`)
    return ui
  }
  try {
    await visit(`${baseUrl}/tournaments/new`)
    const roundMode = page.locator('select[name="roundCountMode"]')
    const roundCount = page.locator('input[aria-label="Numero turni personalizzato"]')
    assert.equal(await roundMode.inputValue(), 'AUTO')
    assert.equal(await roundCount.count(), 0,
      'The custom round count is hidden in automatic mode')
    assert.equal(await page.locator('input[type="hidden"][name="roundCount"]').inputValue(), '4',
      'Automatic mode submits the current valid round count')
    await roundMode.selectOption('MANUAL')
    assert.equal(await roundCount.count(), 1)
    assert.equal(await roundCount.isEnabled(), true,
      'The custom round count becomes enabled in manual mode')
    await roundCount.fill('6')
    await roundCount.fill('')
    await roundMode.selectOption('AUTO')
    assert.equal(await roundCount.count(), 0)
    assert.equal(await page.locator('input[type="hidden"][name="roundCount"]').inputValue(), '6',
      'Automatic mode submits one valid last roundCount value')
    await page.locator('input[name="name"]').fill('UI timer persistence')
    await action(page, () => page.getByRole('button', { name: 'Crea', exact: true }).click())
    await page.waitForURL(url => /^\/tournaments\/[^/]+$/.test(url.pathname) && !url.pathname.endsWith('/new'))
    const timerTournamentId = new URL(page.url()).pathname.split('/').at(-1)!
    await page.getByRole('button', { name: 'Play timer', exact: true }).click()
    await page.waitForURL(url => url.pathname === '/timer')
    await page.getByText(/Timer torneo:/).waitFor()
    await visit(`${baseUrl}/tournaments/${timerTournamentId}`)
    const firstTimerState = await page.evaluate(() =>
      window.sessionStorage.getItem('mantis.activeTournamentTimer.v1'))
    await page.getByRole('button', { name: 'Play timer', exact: true }).click()
    const replacementDialog = page.getByRole('dialog')
    await replacementDialog.waitFor()
    await replacementDialog.getByRole('button', { name: 'Annulla', exact: true }).click()
    const timerStateAfterCancel = await page.evaluate(() =>
      window.sessionStorage.getItem('mantis.activeTournamentTimer.v1'))
    assert.equal(timerStateAfterCancel, firstTimerState,
      'Canceling timer replacement preserves the active timer')
    await page.evaluate(() => {
      const key = 'mantis.activeTournamentTimer.v1'
      const timer = JSON.parse(window.sessionStorage.getItem(key)!)
      timer.endsAt = Date.now() + 500
      timer.alarmPlayed = false
      window.sessionStorage.setItem(key, JSON.stringify(timer))
    })
    await page.reload({ waitUntil: 'networkidle' })
    await page.getByText('Tempo scaduto').waitFor()
    const expiredState = await page.evaluate(() =>
      JSON.parse(window.sessionStorage.getItem('mantis.activeTournamentTimer.v1')!)
    )
    assert.equal(expiredState.alarmPlayed, true,
      'The expired timer persists its one-shot gong state')
    await page.reload({ waitUntil: 'networkidle' })
    const expiredStateAfterReload = await page.evaluate(() =>
      JSON.parse(window.sessionStorage.getItem('mantis.activeTournamentTimer.v1')!)
    )
    assert.equal(expiredStateAfterReload.alarmPlayed, true,
      'Reload does not replay the persisted gong')
    await visit(`${baseUrl}/tournaments`)
    await page.getByText(/Timer torneo:/).waitFor()
    await page.reload({ waitUntil: 'networkidle' })
    await page.getByText(/Timer torneo:/).waitFor()

    for (const legacyId of process.env.MANTIS_UI_CONTROLS_ONLY === '1' ? [] : cases) {
      const f = loadFixture(legacyId)
      // Validate any supplied reference before starting the replay.
      loadReference(f)
      currentTournament = legacyId
      currentRound = 0
      console.log(`Torneo ${legacyId}: iscrizioni e replay di ${f.rounds.length} turni`)
      await visit(`${baseUrl}/tournaments/new`)
      await page.locator('input[name=name]').fill(`Legacy parity ${legacyId}`)
      await page.locator('select[name=roundCountMode]').selectOption('MANUAL')
      await page.locator('input[name=roundCount]').fill(String(f.rounds.length))
      await page.locator('select[name=gameId]').selectOption('1')
      await page.locator('select[name=type]').selectOption('SWISS')
      await page.locator('select[name=format]').selectOption('CONSTRUCTED')
      await action(page, () => page.getByRole('button', { name: 'Crea', exact: true }).click())
      await page.waitForURL(url => /^\/tournaments\/[^/]+$/.test(url.pathname) && !url.pathname.endsWith('/new'))
      const tournamentId = new URL(page.url()).pathname.split('/').at(-1)!
      for (const alias of f.players) {
        await visit(`${baseUrl}/tournaments/${tournamentId}?tab=players`)
        const form = formFor('Crea e Iscrivi')
        await form.locator('input[name=firstName]').fill(alias)
        await form.locator('input[name=lastName]').fill(`Legacy${legacyId}`)
        await action(page, () => form.getByRole('button', { name: 'Crea e Iscrivi', exact: true }).click())
      }
      const tournament = await db.tournament.findUniqueOrThrow({ where: { id: tournamentId },
        include: { enrollments: { include: { player: true } } } })
      assert.equal(tournament.enrollments.length, f.players.length)
      const aliases = new Map(tournament.enrollments.map(e => [e.playerId, e.player.firstName]))
      const ids = new Map(Array.from(aliases, ([id, alias]) => [alias, id]))
      let previousUi: Standing[] = []
      for (const round of f.rounds) {
        currentRound = round.number
        console.log(`  ${legacyId}: turno ${round.number}`)
        await visit(`${baseUrl}/tournaments/${tournamentId}`)
        await action(page, () => page.getByRole('button', { name: `Abbina round ${round.number}`, exact: true }).click())
        if (round.number > 1) await verifyRound(f, tournamentId, round.number - 1, aliases, 'closed-round')
        await visit(`${baseUrl}/tournaments/${tournamentId}?round=${round.number}`)
        consistency(f, round.number, 'open-round/previous-standings', previousUi, await readUi(f))
        await visit(`${baseUrl}/tournaments/${tournamentId}?round=${round.number}`)
        assert.equal(await page.getByRole('button', { name: 'Fine Round', exact: true }).count(), 0)
        const generated = await db.match.findMany({ where: { tournamentId, roundNumber: round.number } })
        await page.getByRole('button', { name: 'Abbinamenti manuali', exact: true }).click()
        const dialog = page.getByRole('dialog', { name: 'Abbinamenti manuali' })
        for (const match of generated) {
          await dialog.getByRole('option').filter({ hasText: `Legacy${legacyId} ${aliases.get(match.player1Id!)}` }).click()
          await dialog.getByRole('button', { name: 'Split →', exact: true }).click()
        }
        assert.deepEqual(await db.match.findMany({ where: { tournamentId, roundNumber: round.number } }), generated,
          'Splits stay in the draft until Save and Exit')
        if (round.number === 1) {
          await dialog.getByRole('button', { name: 'Annulla', exact: true }).click()
          assert.deepEqual(await db.match.findMany({ where: { tournamentId, roundNumber: round.number } }), generated,
            'Cancel discards all splits without restoring database checkpoints')
          await page.getByRole('button', { name: 'Abbinamenti manuali', exact: true }).click()
          for (const match of generated) {
            await dialog.getByRole('option').filter({ hasText: `Legacy${legacyId} ${aliases.get(match.player1Id!)}` }).click()
            await dialog.getByRole('button', { name: 'Split →', exact: true }).click()
          }
        }
        for (const match of round.matches.filter(m => !m.isBye)) {
          await dialog.getByRole('checkbox', { name: `Abbina Legacy${legacyId} ${match.player1Id}`, exact: true }).check()
          await dialog.getByRole('checkbox', { name: `Abbina Legacy${legacyId} ${match.player2Id}`, exact: true }).check()
          await dialog.getByRole('button', { name: '← Abbina', exact: true }).click()
        }
        await action(page, () => dialog.getByRole('button', { name: 'Salva ed esci', exact: true }).click())
        add(legacyId, round.number, 'manual-pool-navigation', [])
        const played = round.matches.filter(m => !m.isBye)
        for (let index = 0; index < played.length; index++) {
          const match = played[index]
          await visit(`${baseUrl}/tournaments/${tournamentId}?round=${round.number}`)
          await page.getByRole('table', { name: 'Abbinamenti', exact: true }).getByRole('row')
            .filter({ hasText: `Legacy${legacyId} ${match.player1Id}` }).click()
          const winner = page.locator(`input[type=radio][name=winnerId][value="${ids.get(match.winnerId)}"]`)
          await action(page, () => winner.click())
          if (round.number === 1 && index === 0) {
            await page.getByRole('table', { name: 'Abbinamenti', exact: true }).getByRole('row')
              .filter({ hasText: `Legacy${legacyId} ${match.player1Id}` }).click()
            await action(page, () => page.getByRole('button', { name: 'Non riportato', exact: true }).click())
            const reset = await db.match.findFirstOrThrow({ where: { tournamentId, roundNumber: round.number, player1Id: ids.get(match.player1Id) } })
            assert.equal(reset.result, 'PENDING')
            assert.equal(reset.gamesWon1 + reset.gamesWon2, 0)
            await page.getByRole('table', { name: 'Abbinamenti', exact: true }).getByRole('row')
              .filter({ hasText: `Legacy${legacyId} ${match.player1Id}` }).click()
            await action(page, () => winner.click())
            const drop = page.getByRole('checkbox', { name: `Drop Legacy${legacyId} ${match.player1Id}`, exact: true })
            await action(page, () => drop.click())
            assert.equal((await db.enrollment.findUniqueOrThrow({ where: { playerId_tournamentId: { playerId: ids.get(match.player1Id)!, tournamentId } } })).dropped, true)
            await action(page, () => drop.click())
            assert.equal((await db.enrollment.findUniqueOrThrow({ where: { playerId_tournamentId: { playerId: ids.get(match.player1Id)!, tournamentId } } })).dropped, false)
          }
          if (index < played.length - 1)
            consistency(f, round.number, `partial/${match.winnerId}/previous-standings`, previousUi, await readUi(f))
        }
        previousUi = await verifyRound(f, tournamentId, round.number, aliases, 'completed-round', false)
        await page.screenshot({ path: path.join(artifacts, `${legacyId}-round-${round.number}.png`), fullPage: true })
      }
      await visit(`${baseUrl}/tournaments/${tournamentId}`)
      await action(page, () => page.getByRole('button', { name: 'Chiudi Torneo', exact: true }).click())
      assert.equal((await db.tournament.findUniqueOrThrow({ where: { id: tournamentId } })).progress, 'FINISHED')
      await verifyRound(f, tournamentId, f.rounds.length, aliases, 'closed-round')
      for (const r of f.rounds) await verifyRound(f, tournamentId, r.number, aliases, 'history')
      completed.push({ fixture: f, id: tournamentId, aliases })
    }
    console.log('Regressioni: bozza superata, checkpoint, rigenerazione e annullamento round')
    const smokePlayers = completed.length ? Array.from(completed[0].aliases.keys()).slice(0, 4) : await Promise.all(Array.from({ length: 4 }, async (_, index) => (await db.player.create({ data: { firstName: `P${index}`, lastName: 'UI Regression' } })).id))
    const smoke = await db.tournament.create({ data: { name: 'UI regression', roundCount: 2,
      enrollments: { create: smokePlayers.map(playerId => ({ playerId })) } } })
    const smokeUrl = `${baseUrl}/tournaments/${smoke.id}`
    await page.setViewportSize({ width: 1920, height: 1080 })
    await visit(smokeUrl)
    const mainBox = await page.locator('main').boundingBox()
    assert.ok(mainBox && mainBox.width >= 1800, `Wide main width was ${mainBox?.width ?? 0}px`)
    await page.setViewportSize({ width: 900, height: 720 })
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      'The document gained horizontal overflow at a narrow viewport')
    await page.setViewportSize({ width: 1440, height: 1100 })
    const confirmPlayer = await db.player.create({ data: {
      firstName: 'Dialog', lastName: 'Confirmation',
    } })
    nativeDialogs.length = 0
    try {
      await visit(`${baseUrl}/players`)
      const deleteForm = page.locator('form').filter({
        has: page.locator(`input[name="playerId"][value="${confirmPlayer.id}"]`),
      })
      assert.equal(await deleteForm.count(), 1, 'Player delete form is present')
      const deleteButton = deleteForm.getByRole('button', { name: 'Elimina', exact: true })
      await deleteButton.click()
      const confirmation = page.getByRole('dialog')
      assert.equal(await confirmation.count(), 1, 'Confirmation uses a Mantis dialog')
      assert.deepEqual(nativeDialogs, [], 'Confirmation does not use a browser popup')
      await confirmation.getByRole('button', { name: 'Annulla', exact: true }).click()
      assert.equal(await db.player.count({ where: { id: confirmPlayer.id } }), 1,
        'Cancel leaves the player unchanged')
      await deleteButton.click()
      await action(page, () => confirmation.getByRole('button', { name: 'Conferma', exact: true }).click())
      assert.equal(await db.player.count({ where: { id: confirmPlayer.id } }), 0,
        'Confirm deletes the player exactly once')
    } finally {
      await db.player.deleteMany({ where: { id: confirmPlayer.id } })
    }
    const validationPosts: string[] = []
    const trackValidationPost = (request: Request) => {
      if (request.method() === 'POST' && request.url().startsWith(baseUrl)) {
        validationPosts.push(request.url())
      }
    }
    page.on('request', trackValidationPost)
    try {
      await visit(`${baseUrl}/players/new`)
      const newPlayerForm = page.locator('form').filter({
        has: page.getByRole('button', { name: 'Salva', exact: true }),
      })
      nativeDialogs.length = 0
      await newPlayerForm.getByRole('button', { name: 'Salva', exact: true }).click()
      let validationDialog = page.getByRole('dialog')
      assert.equal(await validationDialog.count(), 1, 'Required validation uses one Mantis dialog')
      assert.match(await validationDialog.innerText(), /Nome/)
      assert.match(await validationDialog.innerText(), /obbligatorio/i)
      assert.deepEqual(nativeDialogs, [], 'Required validation does not use a browser popup')
      assert.deepEqual(validationPosts, [], 'Required validation does not submit the form')
      await validationDialog.getByRole('button', { name: 'Chiudi', exact: true }).click()
      assert.equal(await page.locator('[name="firstName"]').evaluate(
        element => element === document.activeElement,
      ), true, 'Closing required validation returns focus to the first invalid field')

      await page.locator('[name="firstName"]').fill('Ada')
      await page.locator('[name="lastName"]').fill('Lovelace')
      await page.locator('[name="udeId"]').fill('invalid')
      validationPosts.length = 0
      await newPlayerForm.getByRole('button', { name: 'Salva', exact: true }).click()
      validationDialog = page.getByRole('dialog')
      assert.equal(await validationDialog.count(), 1, 'Pattern validation uses one Mantis dialog')
      assert.match(await validationDialog.innerText(), /UDE/i)
      assert.match(await validationDialog.innerText(), /formato|valido|valida/i)
      assert.deepEqual(nativeDialogs, [], 'Pattern validation does not use a browser popup')
      assert.deepEqual(validationPosts, [], 'Pattern validation does not submit the form')
      await validationDialog.getByRole('button', { name: 'Chiudi', exact: true }).click()
      assert.equal(await page.locator('[name="udeId"]').evaluate(
        element => element === document.activeElement,
      ), true, 'Closing pattern validation returns focus to the invalid UDE field')
    } finally {
      page.off('request', trackValidationPost)
    }
    await visit(`${baseUrl}/data`)
    const catalogUrl = 'https://github.com/GianmarcoRuffi/mantis-downloads/releases/latest/download/mantis-catalog-v1.json'
    assert.equal(
      await page.getByRole('link', { name: 'Scarica catalogo legacy (GitHub)' }).getAttribute('href'),
      catalogUrl,
      'The downloadable legacy catalog links to the published asset',
    )
    const catalog = {
      version: 1,
      players: [
        { firstName: 'CatalogAda', lastName: 'Import', udeId: '1234567890' },
        { firstName: 'CatalogGrace', lastName: 'Import' },
      ],
      tournaments: [{
        sourceId: 'ui-legacy-data',
        name: 'Catalog import storico',
        date: '2020-06-15',
        type: 'SWISS',
        format: 'CONSTRUCTED',
        gameId: 1,
        roundCount: 4,
        location: 'Sala legacy',
      }],
    }
    await page.locator('input[name="catalog"]').setInputFiles({
      name: 'catalog.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(catalog)),
    })
    await page.getByRole('button', { name: 'Anteprima catalogo', exact: true }).click()
    await page.getByText('Giocatori da inserire: 2 · già presenti: 0').waitFor()
    await page.getByText('Tornei da inserire: 1 · già presenti: 0').waitFor()
    await page.getByRole('button', { name: 'Importa catalogo', exact: true }).click()
    let importDialog = page.getByRole('dialog')
    assert.equal(await importDialog.count(), 1, 'Import requires Mantis confirmation')
    assert.deepEqual(nativeDialogs, [], 'Import confirmation does not use a browser popup')
    await importDialog.getByRole('button', { name: 'Annulla', exact: true }).click()
    assert.equal(await db.tournament.count({ where: { legacySourceId: 'ui-legacy-data' } }), 0,
      'Canceling the import leaves the database unchanged')
    await page.getByRole('button', { name: 'Importa catalogo', exact: true }).click()
    importDialog = page.getByRole('dialog')
    await importDialog.getByRole('button', { name: 'Conferma', exact: true }).click()
    await page.getByText(
      'Import completato. Giocatori inseriti: 2; già presenti: 0. Tornei inseriti: 1; già presenti: 0.',
    ).waitFor()
    const importedTournament = await db.tournament.findUniqueOrThrow({
      where: { legacySourceId: 'ui-legacy-data' },
    })
    assert.equal(importedTournament.progress, 'FINISHED')
    assert.equal(importedTournament.currentRound, 0)
    assert.equal(await db.enrollment.count({ where: { tournamentId: importedTournament.id } }), 0)
    await visit(`${baseUrl}/tournaments/${importedTournament.id}?tab=players`)
    assert.equal(await page.getByRole('link', { name: 'Iscritti (0)' }).count(), 1)
    assert.equal(await page.locator('#publish-tournament-rating').count(), 0)
    assert.equal(await page.getByRole('button', { name: /Invia .*classifica generale/ }).count(), 0)

    const exportResponse = await page.request.get(`${baseUrl}/api/data/catalog`)
    assert.ok(exportResponse.ok(), 'Catalog export endpoint returns a downloadable file')
    assert.match(exportResponse.headers()['content-disposition'] ?? '', /mantis-catalog-v1\.json/)
    const exportedCatalog = await exportResponse.json()
    assert.deepEqual(
      Object.keys(exportedCatalog.players.find((player: { firstName: string }) =>
        player.firstName === 'CatalogAda')).sort(),
      ['firstName', 'lastName', 'udeId'],
      'Export contains only the allowed player fields',
    )
    assert.deepEqual(
      Object.keys(exportedCatalog.tournaments.find((tournament: { sourceId: string }) =>
        tournament.sourceId === 'ui-legacy-data')).sort(),
      ['date', 'format', 'gameId', 'location', 'name', 'roundCount', 'sourceId', 'type'],
      'Export contains only the allowed tournament fields',
    )

    await visit(`${baseUrl}/data`)
    const oversizedRequests: string[] = []
    const trackOversizedRequest = (request: Request) => {
      if (request.method() === 'POST' && request.url().startsWith(baseUrl)) {
        oversizedRequests.push(request.url())
      }
    }
    page.on('request', trackOversizedRequest)
    try {
      await page.locator('input[name="catalog"]').setInputFiles({
        name: 'oversized.json',
        mimeType: 'application/json',
        buffer: Buffer.alloc(5 * 1024 * 1024 + 1),
      })
      await page.getByRole('button', { name: 'Anteprima catalogo', exact: true }).click()
      const oversizedDialog = page.getByRole('dialog')
      await oversizedDialog.waitFor()
      assert.match(await oversizedDialog.innerText(), /5 MiB/)
      assert.deepEqual(nativeDialogs, [], 'Upload validation does not use a browser popup')
      assert.deepEqual(oversizedRequests, [], 'Oversized uploads are rejected before reaching the server')
      await oversizedDialog.getByRole('button', { name: 'Chiudi', exact: true }).click()
    } finally {
      page.off('request', trackOversizedRequest)
    }

    const backupRequests: string[] = []
    const trackBackupRequest = (request: Request) => {
      if (request.url().includes('/api/data/database')) backupRequests.push(request.url())
    }
    page.on('request', trackBackupRequest)
    try {
      const backupButton = page.getByRole('button', { name: 'Scarica backup SQLite', exact: true })
      await backupButton.click()
      const backupDialog = page.getByRole('dialog')
      assert.equal(await backupDialog.count(), 1, 'Backup download requires Mantis confirmation')
      assert.deepEqual(backupRequests, [], 'Backup download does not start before confirmation')
      await backupDialog.getByRole('button', { name: 'Annulla', exact: true }).click()
      assert.deepEqual(backupRequests, [], 'Canceling backup confirmation does not download the file')
      await backupButton.click()
      const downloadPromise = page.waitForEvent('download')
      await page.getByRole('dialog').getByRole('button', { name: 'Conferma', exact: true }).click()
      const download = await downloadPromise
      assert.match(download.suggestedFilename(), /^mantis-backup-.*\.db$/)
      assert.equal(backupRequests.length, 1, 'Backup starts only after explicit confirmation')
    } finally {
      page.off('request', trackBackupRequest)
    }
    const tokenPlayer = await db.player.create({
      data: { firstName: 'Rating', lastName: 'Token Dialog', udeId: '1234567890' },
    })
    const tokenTournament = await db.tournament.create({
      data: {
        name: 'Rating token dialog test',
        gameId: 1,
        progress: 'FINISHED',
        enrollments: { create: { playerId: tokenPlayer.id } },
      },
    })
    const publishRequests: string[] = []
    const trackPublishRequest = (request: Request) => {
      if (request.method() === 'POST' && request.url().startsWith(`${baseUrl}/tournaments/${tokenTournament.id}`)) {
        publishRequests.push(request.url())
      }
    }
    page.on('request', trackPublishRequest)
    try {
      await visit(`${baseUrl}/tournaments/${tokenTournament.id}`)
      await page.getByRole('button', { name: /Invia risultati torneo alla classifica generale/ }).click()
      let tokenDialog = page.getByRole('dialog')
      await tokenDialog.waitFor()
      assert.match(await tokenDialog.innerText(), /token/i)
      assert.match(await tokenDialog.innerText(), /amministratore/i)
      assert.deepEqual(publishRequests, [], 'Opening token setup does not publish')
      await tokenDialog.getByRole('button', { name: 'Annulla', exact: true }).click()
      assert.deepEqual(publishRequests, [], 'Canceling token setup does not publish')
      assert.equal((await db.tournament.findUniqueOrThrow({
        where: { id: tokenTournament.id },
      })).ratingPending, null)

      await visit(`${baseUrl}/tournaments/${tokenTournament.id}?status=rating-token-rejected`)
      tokenDialog = page.getByRole('dialog')
      await tokenDialog.waitFor()
      assert.match(await tokenDialog.innerText(), /non accettato|autenticazione.*rifiutata/i)
      assert.equal(await tokenDialog.locator('input[type="password"]').inputValue(), '')
      await tokenDialog.getByRole('button', { name: 'Annulla', exact: true }).click()
      add('*', 0, 'rating-token-dialog', [])
    } finally {
      page.off('request', trackPublishRequest)
      await db.enrollment.deleteMany({ where: { tournamentId: tokenTournament.id } })
      await db.tournament.delete({ where: { id: tokenTournament.id } })
      await db.player.delete({ where: { id: tokenPlayer.id } })
    }
    await visit(`${smokeUrl}?status=invalid-tournament-metadata`)
    const metadataError = page.getByRole('status').filter({
      hasText: "Controlla la località, l'organizzatore e l'elenco degli arbitri.",
    })
    assert.match(await metadataError.getAttribute('class') ?? '', /bg-amber-50/)
    add('*', 0, 'invalid-tournament-metadata-toast', [])
    await visit(smokeUrl)
    await action(page, () => page.getByRole('button', { name: 'Abbina round 1', exact: true }).click())
    assert.equal(await page.getByRole('button', { name: 'Abbina round 2', exact: true }).isDisabled(), true)
    assert.equal(await page.getByRole('button', { name: 'Chiudi Torneo', exact: true }).isDisabled(), true)
    const actionsMenu = page.locator('details').filter({ hasText: 'Altre azioni' })
    const staleTab = await context.newPage()
    try {
      await visit(smokeUrl, staleTab)
      await staleTab.getByRole('button', { name: 'Abbinamenti manuali', exact: true }).click()
      const first = await db.match.findFirstOrThrow({ where: { tournamentId: smoke.id }, orderBy: { tableNumber: 'asc' } })
      await page.getByRole('button', { name: `Seleziona tavolo ${first.tableNumber}`, exact: true }).click()
      await action(page, () => page.locator(`input[name=winnerId][value="${first.player1Id}"]`).click())
      const beforeStale = await db.match.findMany({ where: { tournamentId: smoke.id } })
      await action(staleTab, () => staleTab.getByRole('button', { name: 'Salva ed esci', exact: true }).click())
      await staleTab.waitForURL(url => url.searchParams.get('status') === 'manual-pairing-stale')
      assert.deepEqual(await db.match.findMany({ where: { tournamentId: smoke.id } }), beforeStale)
      if (await actionsMenu.getAttribute('open') === null) await page.getByText('Altre azioni', { exact: true }).click()
      await action(page, () => page.getByRole('button', { name: 'Annulla ultima azione', exact: true }).click())
      assert.equal((await db.match.findUniqueOrThrow({ where: { id: first.id } })).result, 'PENDING')
      await visit(smokeUrl)
      await action(page, () => page.getByRole('button', { name: 'Rigenera abbinamenti', exact: true }).click())
      const regenerated = await db.match.findMany({ where: { tournamentId: smoke.id } })
      assert.equal(regenerated.length, 2)
      assert.ok(regenerated.every(match => match.result === 'PENDING'))
      assert.ok(regenerated.every(match => match.id !== first.id))
      const table = regenerated[0]
      await page.getByRole('button', { name: `Seleziona tavolo ${table.tableNumber}`, exact: true }).click()
      await action(page, () => page.locator(`input[name=winnerId][value="${table.player1Id}"]`).click())
      const savedRound = await db.match.findMany({ where: { tournamentId: smoke.id }, orderBy: { id: 'asc' } })
      assert.equal(savedRound.find(match => match.id === table.id)?.result, 'P1_WIN')
      if (await actionsMenu.getAttribute('open') === null) await page.getByText('Altre azioni', { exact: true }).click()
      await action(page, () => page.getByRole('button', { name: 'Annulla ultimo round', exact: true }).click())
      assert.equal((await db.tournament.findUniqueOrThrow({ where: { id: smoke.id } })).currentRound, 0)
      assert.equal(await db.match.count({ where: { tournamentId: smoke.id } }), 0)
      await page.getByRole('button', {
        name: 'Annulla ultima azione',
        exact: true,
        includeHidden: true,
      }).waitFor({ state: 'detached' })
      if (!await page.getByText('Altre azioni', { exact: true }).evaluate(el => el.closest('details')?.open)) {
        await page.getByText('Altre azioni', { exact: true }).click()
      }
      await action(page, () => page.getByRole('button', { name: 'Ripristina round annullato', exact: true }).click())
      assert.equal((await db.tournament.findUniqueOrThrow({ where: { id: smoke.id } })).currentRound, 1)
      assert.deepEqual(await db.match.findMany({ where: { tournamentId: smoke.id }, orderBy: { id: 'asc' } }),
        savedRound)
      add('*', 0, 'round-controls-and-stale-draft', [])
    } finally { await staleTab.close() }
    console.log('Riavvio server e verifica di tutti i turni persistiti')
    await restart()
    for (const t of completed) for (const round of t.fixture.rounds)
      await verifyRound(t.fixture, t.id, round.number, t.aliases, 'restart')
    add('*', 0, 'browser-errors', browserErrors.map(error => ({ tournament: '*', round: 0,
      player: '*', layer: 'browser-errors', field: 'pageerror', expected: null, actual: error })))
  } catch (error) {
    checks.push({ tournament: currentTournament, round: currentRound, layer: 'ui-execution',
      status: 'FAIL', differences: [], detail: String(error) })
    await page.screenshot({ path: path.join(artifacts, 'failure.png'), fullPage: true }).catch(() => {})
    throw error
  } finally { await browser.close() }
}
