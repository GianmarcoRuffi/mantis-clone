import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { chromium } from "playwright-core";
import { startMockRatingService } from "./support/mock-rating-service.mjs";
import { createTestEnvironment } from "./support/test-environment.mjs";

const mockOptions = { ratingToken: "fixture" };

function openDatabase(databasePath) {
  return new DatabaseSync(databasePath, { readOnly: true });
}

function readOne(databasePath, sql, ...parameters) {
  const db = openDatabase(databasePath);
  try {
    return db.prepare(sql).get(...parameters);
  } finally {
    db.close();
  }
}

function readMany(databasePath, sql, ...parameters) {
  const db = openDatabase(databasePath);
  try {
    return db.prepare(sql).all(...parameters);
  } finally {
    db.close();
  }
}

async function waitForValue(databasePath, sql, parameters, predicate) {
  const deadline = Date.now() + 10_000;
  let value;
  while (Date.now() < deadline) {
    try {
      value = readOne(databasePath, sql, ...parameters);
      if (predicate(value)) return value;
    } catch (error) {
      if (error?.errcode !== 5) throw error;
    }
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error(`Timed out waiting for database state: ${JSON.stringify(value)}`);
}

async function clickAndConfirm(page, button) {
  await button.click();
  const dialog = page.getByRole("dialog", { name: "Conferma operazione" });
  await dialog.getByRole("button", { name: "Conferma", exact: true }).click();
}

async function createPlayer(page, baseUrl, firstName, lastName) {
  await page.goto(`${baseUrl}/players/new`);
  await page.locator('[name="firstName"]').fill(firstName);
  await page.locator('[name="lastName"]').fill(lastName);
  await page.getByRole("button", { name: "Salva" }).click();
  await page.waitForURL(/\/players$/);
}

async function createTournament(page, {
  baseUrl,
  name,
  roundCount = 1,
  mode = "MANUAL",
}) {
  await page.goto(`${baseUrl}/tournaments/new`);
  await page.locator('[name="name"]').fill(name);
  await page.locator('[name="gameId"]').selectOption("1");
  await page.locator('[name="format"]').selectOption("CONSTRUCTED");
  await page.locator('[name="ratingTier"]').selectOption("Local");
  await page.locator('[name="playedAt"]').fill("2026-03-04");
  await page.locator('[name="location"]').fill("Testville");
  await page.locator('[name="organizer"]').fill("Test Organizer");
  await page.locator('[name="referees"]').fill("Ada Referee\nGrace Referee");
  await page.locator('[name="roundCountMode"]').selectOption(mode);
  if (mode === "MANUAL") {
    await page.locator('[name="roundCount"]').fill(String(roundCount));
  }
  await page.getByRole("button", { name: "Crea" }).click();
  await page.waitForURL(/\/tournaments\/c[a-z0-9]+/);
  return new URL(page.url()).pathname.split("/").at(-1);
}

async function quickEnroll(page, baseUrl, tournamentId, firstName, lastName) {
  await page.goto(`${baseUrl}/tournaments/${tournamentId}?tab=players`);
  const form = page
    .locator("form")
    .filter({ has: page.locator('[name="firstName"]') });
  await form.locator('[name="firstName"]').fill(firstName);
  await form.locator('[name="lastName"]').fill(lastName);
  await form.getByRole("button", { name: "Crea e Iscrivi" }).click();
  await page
    .getByText("Nuovo giocatore creato e iscritto correttamente.")
    .waitFor();
}

async function selectAndSaveWinner(page, databasePath, tournamentId, match, playerId) {
  const player = readOne(
    databasePath,
    'SELECT firstName, lastName FROM "Player" WHERE id = ?',
    playerId,
  );
  await page
    .getByRole("button", {
      name: new RegExp(`^Seleziona tavolo ${match.tableNumber}(?:\\s|$)`),
    })
    .first()
    .click();
  await page
    .getByRole("radio", { name: `Vince ${player.lastName} ${player.firstName}` })
    .click();
  await waitForValue(
    databasePath,
    'SELECT result FROM "Match" WHERE id = ?',
    [match.id],
    (result) => result?.result === (playerId === match.player1Id ? "P1_WIN" : "P2_WIN"),
  );
}

async function completePendingRound(page, environment, tournamentId, round) {
  const matches = readMany(
    environment.databasePath,
    'SELECT id, tableNumber, player1Id, player2Id, result, isBye FROM "Match" WHERE tournamentId = ? AND roundNumber = ? ORDER BY tableNumber',
    tournamentId,
    round,
  );
  for (const match of matches) {
    if (match.result !== "PENDING" || match.isBye || !match.player1Id) continue;
    await page.goto(`${environment.baseUrl}/tournaments/${tournamentId}?round=${round}`);
    await selectAndSaveWinner(
      page,
      environment.databasePath,
      tournamentId,
      match,
      match.player1Id,
    );
  }
}

test("tournament setup, enrollment, Swiss results, rollback and archive stay consistent", async () => {
  const mock = await startMockRatingService();
  let environment;
  let browser;
  try {
    environment = await createTestEnvironment({
      ...mockOptions,
      ratingServiceUrl: mock.url,
    });
    browser = await chromium.launch(
      process.env.MANTIS_TEST_BROWSER
        ? { executablePath: process.env.MANTIS_TEST_BROWSER }
        : {},
    );
    const page = await browser.newPage();

    await createPlayer(page, environment.baseUrl, "Ada", "Lovelace");
    const tournamentId = await createTournament(page, {
      baseUrl: environment.baseUrl,
      name: "Swiss UI Regression",
      roundCount: 2,
    });

    await page.goto(`${environment.baseUrl}/tournaments/${tournamentId}?tab=players`);
    await page.getByLabel("Cerca giocatore da iscrivere").fill("Lovelace Ada");
    await page
      .getByLabel("Giocatore da iscrivere", { exact: true })
      .selectOption({ index: 1 });
    await page.getByRole("button", { name: "Iscrivi", exact: true }).click();
    await page.getByText("Giocatore iscritto correttamente al torneo.").waitFor();

    await quickEnroll(page, environment.baseUrl, tournamentId, "Grace", "Hopper");
    await quickEnroll(page, environment.baseUrl, tournamentId, "Katherine", "Johnson");
    await quickEnroll(page, environment.baseUrl, tournamentId, "Dorothy", "Vaughan");
    await quickEnroll(page, environment.baseUrl, tournamentId, "Extra", "Player");
    const extra = page.getByRole("listitem").filter({ hasText: "Player Extra" });
    await extra.getByRole("button", { name: "Rimuovi" }).click();
    await page.getByText("Iscrizione rimossa dal torneo.").waitFor();

    const tournament = readOne(
      environment.databasePath,
      'SELECT name, location, organizer, referees, ratingTier, date, roundCount, roundCountMode, progress FROM "Tournament" WHERE id = ?',
      tournamentId,
    );
    assert.deepEqual({ ...tournament }, {
      name: "Swiss UI Regression",
      location: "Testville",
      organizer: "Test Organizer",
      referees: "Ada Referee\nGrace Referee",
      ratingTier: "Local",
      date: 1772582400000,
      roundCount: 2,
      roundCountMode: "MANUAL",
      progress: "ACTIVE",
    });
    assert.equal(
      readOne(
        environment.databasePath,
        'SELECT COUNT(*) AS count FROM "Enrollment" WHERE tournamentId = ?',
        tournamentId,
      ).count,
      4,
    );

    await page.goto(`${environment.baseUrl}/tournaments/${tournamentId}?round=0`);
    await page.getByRole("button", { name: "Abbina round 1" }).click();
    await page.getByText("Abbinamenti del nuovo round generati.").waitFor();
    let matches = readMany(
      environment.databasePath,
      'SELECT id, tableNumber, player1Id, player2Id, result, isBye FROM "Match" WHERE tournamentId = ? AND roundNumber = 1 ORDER BY tableNumber',
      tournamentId,
    );
    assert.equal(matches.length, 2);

    const originalPairs = matches.map(({ player1Id, player2Id }) => [
      player1Id,
      player2Id,
    ]);
    await page.getByRole("button", { name: "Abbinamenti manuali" }).click();
    await page.getByRole("heading", { name: "Abbinamenti manuali" }).waitFor();
    await page
      .getByRole("listbox", { name: "Incontri da separare" })
      .getByRole("option")
      .first()
      .dblclick();
    await page.getByRole("button", { name: "Annulla", exact: true }).click();
    await page
      .getByRole("dialog", { name: "Abbinamenti manuali" })
      .waitFor({ state: "detached" });
    matches = readMany(
      environment.databasePath,
      'SELECT player1Id, player2Id FROM "Match" WHERE tournamentId = ? AND roundNumber = 1 ORDER BY tableNumber',
      tournamentId,
    );
    assert.deepEqual(matches.map(({ player1Id, player2Id }) => [
      player1Id,
      player2Id,
    ]), originalPairs);

    await page.getByRole("button", { name: "Abbinamenti manuali" }).click();
    await page
      .getByRole("listbox", { name: "Incontri da separare" })
      .getByRole("option")
      .first()
      .dblclick();
    const pool = page.getByRole("region", {
      name: "Giocatori senza avversario",
    });
    await pool.getByRole("checkbox").nth(0).check();
    await pool.getByRole("checkbox").nth(1).check();
    await page.getByRole("button", { name: "← Abbina" }).click();
    await page.getByRole("button", { name: "Salva ed esci" }).click();
    await page.getByText("Abbinamenti manuali salvati.").waitFor();
    assert.equal(
      readOne(
        environment.databasePath,
        'SELECT COUNT(*) AS count FROM "Match" WHERE tournamentId = ? AND roundNumber = 1 AND isManual = 1',
        tournamentId,
      ).count,
      1,
    );

    matches = readMany(
      environment.databasePath,
      'SELECT id, tableNumber, player1Id, player2Id, result, isBye FROM "Match" WHERE tournamentId = ? AND roundNumber = 1 ORDER BY tableNumber',
      tournamentId,
    );
    await page.goto(`${environment.baseUrl}/tournaments/${tournamentId}?round=1`);
    await selectAndSaveWinner(
      page,
      environment.databasePath,
      tournamentId,
      matches[0],
      matches[0].player1Id,
    );
    await page.getByText("Risultato salvato e classifiche aggiornate.").waitFor();
    await page.goto(
      `${environment.baseUrl}/tournaments/${tournamentId}?round=1&view=standings`,
    );
    await page.getByRole("table", { name: "Classifica" }).waitFor();

    await page.goto(`${environment.baseUrl}/tournaments/${tournamentId}?round=1`);
    await selectAndSaveWinner(
      page,
      environment.databasePath,
      tournamentId,
      matches[0],
      matches[0].player2Id,
    );
    assert.equal(
      readOne(
        environment.databasePath,
        'SELECT result FROM "Match" WHERE id = ?',
        matches[0].id,
      ).result,
      "P2_WIN",
    );

    const playerToDrop = readOne(
      environment.databasePath,
      'SELECT firstName, lastName FROM "Player" WHERE id = ?',
      matches[1].player2Id,
    );
    await page.goto(`${environment.baseUrl}/tournaments/${tournamentId}?round=1`);
    await page
      .getByRole("button", {
        name: new RegExp(`^Seleziona tavolo ${matches[1].tableNumber}(?:\\s|$)`),
      })
      .first()
      .click();
    await page
      .getByRole("checkbox", {
        name: `Drop ${playerToDrop.lastName} ${playerToDrop.firstName}`,
      })
      .click();
    await waitForValue(
      environment.databasePath,
      'SELECT dropped, droppedRound FROM "Enrollment" WHERE tournamentId = ? AND playerId = ?',
      [tournamentId, matches[1].player2Id],
      (row) => row?.dropped === 1,
    );
    assert.deepEqual(
      { ...readOne(
        environment.databasePath,
        'SELECT dropped, droppedRound FROM "Enrollment" WHERE tournamentId = ? AND playerId = ?',
        tournamentId,
        matches[1].player2Id,
      ) },
      { dropped: 1, droppedRound: 1 },
    );

    await completePendingRound(page, environment, tournamentId, 1);
    await page.goto(`${environment.baseUrl}/tournaments/${tournamentId}?round=1`);
    await page.getByRole("button", { name: "Abbina round 2" }).click();
    await page.getByText("Abbinamenti del nuovo round generati.").waitFor();
    await waitForValue(
      environment.databasePath,
      'SELECT currentRound FROM "Tournament" WHERE id = ?',
      [tournamentId],
      (row) => row?.currentRound === 2,
    );

    await page.getByText("Altre azioni", { exact: true }).click();
    await clickAndConfirm(
      page,
      page.getByRole("button", { name: "Annulla ultimo round" }),
    );
    await waitForValue(
      environment.databasePath,
      'SELECT currentRound FROM "Tournament" WHERE id = ?',
      [tournamentId],
      (row) => row?.currentRound === 1,
    );
    await page.getByRole("button", { name: "Ripristina round annullato" }).waitFor();
    await page.getByRole("button", { name: "Ripristina round annullato" }).click();
    await waitForValue(
      environment.databasePath,
      'SELECT currentRound FROM "Tournament" WHERE id = ?',
      [tournamentId],
      (row) => row?.currentRound === 2,
    );

    await page.goto(`${environment.baseUrl}/tournaments/${tournamentId}?round=2`);
    const closeButton = page.getByRole("button", { name: "Chiudi Torneo" });
    assert.equal(await closeButton.isDisabled(), true);
    await completePendingRound(page, environment, tournamentId, 2);
    await page.goto(`${environment.baseUrl}/tournaments/${tournamentId}?round=2`);
    await clickAndConfirm(
      page,
      page.getByRole("button", { name: "Chiudi Torneo" }),
    );
    await page.getByText("Torneo chiuso correttamente.").waitFor();
    assert.equal(
      readOne(
        environment.databasePath,
        'SELECT progress FROM "Tournament" WHERE id = ?',
        tournamentId,
      ).progress,
      "FINISHED",
    );

    await page.goto(`${environment.baseUrl}/tournaments`);
    const archived = page.getByRole("row").filter({ hasText: "Swiss UI Regression" });
    await archived.getByText("FINISHED").waitFor();
    await archived.getByRole("link", { name: "Gestisci" }).click();
    await page.getByRole("button", { name: "Riapri Torneo" }).click();
    await waitForValue(
      environment.databasePath,
      'SELECT progress FROM "Tournament" WHERE id = ?',
      [tournamentId],
      (row) => row?.progress === "ACTIVE",
    );
  } finally {
    await browser?.close();
    await environment?.stop();
    await mock.close();
  }
});

test("automatic Swiss rounds follow the active enrollment count", async () => {
  const mock = await startMockRatingService();
  let environment;
  let browser;
  try {
    environment = await createTestEnvironment({
      ...mockOptions,
      ratingServiceUrl: mock.url,
    });
    browser = await chromium.launch(
      process.env.MANTIS_TEST_BROWSER
        ? { executablePath: process.env.MANTIS_TEST_BROWSER }
        : {},
    );
    const page = await browser.newPage();
    const tournamentId = await createTournament(page, {
      baseUrl: environment.baseUrl,
      name: "Automatic Rounds UI Regression",
      mode: "AUTO",
    });
    for (const [firstName, lastName] of [
      ["Ada", "One"],
      ["Grace", "Two"],
      ["Katherine", "Three"],
      ["Dorothy", "Four"],
    ]) {
      await quickEnroll(
        page,
        environment.baseUrl,
        tournamentId,
        firstName,
        lastName,
      );
    }

    await page.goto(
      `${environment.baseUrl}/tournaments/${tournamentId}?tab=players`,
    );
    const automaticRoundPage = await page.locator("body").innerText();
    if (!automaticRoundPage.includes("Turni previsti: 3 (automatici)")) {
      throw new Error(
        `Unexpected automatic-round preview; enrollments=${readOne(
          environment.databasePath,
          'SELECT COUNT(*) AS count FROM "Enrollment" WHERE tournamentId = ? AND dropped = 0',
          tournamentId,
        ).count}; page=${automaticRoundPage.slice(0, 1000)}`,
      );
    }
    await page.getByText("Turni previsti: 3 (automatici)").waitFor();
    await page.goto(`${environment.baseUrl}/tournaments/${tournamentId}?round=0`);
    await page.getByRole("button", { name: "Abbina round 1" }).click();
    await page.getByText("Abbinamenti del nuovo round generati.").waitFor();
    assert.deepEqual(
      { ...readOne(
        environment.databasePath,
        'SELECT roundCount, roundCountMode, currentRound FROM "Tournament" WHERE id = ?',
        tournamentId,
      ) },
      { roundCount: 3, roundCountMode: "AUTO", currentRound: 1 },
    );
  } finally {
    await browser?.close();
    await environment?.stop();
    await mock.close();
  }
});

test("Swiss Top 8 playoff UI advances winners through the final", async () => {
  const mock = await startMockRatingService();
  let environment;
  let browser;
  try {
    environment = await createTestEnvironment({
      ...mockOptions,
      ratingServiceUrl: mock.url,
    });
    browser = await chromium.launch(
      process.env.MANTIS_TEST_BROWSER
        ? { executablePath: process.env.MANTIS_TEST_BROWSER }
        : {},
    );
    const page = await browser.newPage();
    const tournamentId = await createTournament(page, {
      baseUrl: environment.baseUrl,
      name: "Top Eight UI Regression",
      roundCount: 5,
    });
    for (const [firstName, lastName] of [
      ["Ada", "One"],
      ["Grace", "Two"],
      ["Katherine", "Three"],
      ["Dorothy", "Four"],
      ["Mary", "Five"],
      ["Annie", "Six"],
      ["Evelyn", "Seven"],
      ["Frances", "Eight"],
    ]) {
      await quickEnroll(
        page,
        environment.baseUrl,
        tournamentId,
        firstName,
        lastName,
      );
    }

    for (let round = 1; round <= 5; round += 1) {
      await page.goto(
        `${environment.baseUrl}/tournaments/${tournamentId}?round=${round - 1}`,
      );
      const tournamentState = readOne(
        environment.databasePath,
        'SELECT currentRound, roundCount, roundCountMode, progress FROM "Tournament" WHERE id = ?',
        tournamentId,
      );
      const enrollmentCount = readOne(
        environment.databasePath,
        'SELECT COUNT(*) AS count FROM "Enrollment" WHERE tournamentId = ?',
        tournamentId,
      ).count;
      const advanceButton = page.getByRole("button", {
        name: `Abbina round ${round}`,
      });
      if (!(await advanceButton.count())) {
        throw new Error(
          `Round ${round} button missing; state=${JSON.stringify(tournamentState)}, enrollments=${enrollmentCount}, page=${(await page.locator("body").innerText()).slice(0, 1000)}`,
        );
      }
      await page
        .getByRole("button", { name: `Abbina round ${round}` })
        .click();
      await page.getByText("Abbinamenti del nuovo round generati.").waitFor();
      await completePendingRound(page, environment, tournamentId, round);
    }

    await page.goto(`${environment.baseUrl}/tournaments/${tournamentId}?round=5`);
    await page.getByRole("button", { name: "Classifica finale" }).click();
    await page.getByText("Classifica finale Swiss confermata").waitFor();
    await page.getByRole("button", { name: "Genera abbinamenti Top 8" }).click();
    await page.getByRole("region", { name: "Incontri quarti di finale" }).waitFor();
    assert.equal(
      readOne(
        environment.databasePath,
        'SELECT COUNT(*) AS count FROM "PlayoffMatch" WHERE tournamentId = ? AND stage = 1',
        tournamentId,
      ).count,
      4,
    );
    const playoffPdfHref = await page
      .getByRole("link", { name: "Scarica abbinamenti PDF" })
      .first()
      .getAttribute("href");
    const playoffPdf = await page.request.get(
      new URL(playoffPdfHref, environment.baseUrl).toString(),
    );
    assert.equal(playoffPdf.status(), 200);
    assert.match(playoffPdf.headers()["content-type"], /^application\/pdf\b/);
    assert.equal(
      (await playoffPdf.body()).subarray(0, 5).toString("ascii"),
      "%PDF-",
    );

    for (const stage of [1, 2, 3]) {
      const matches = readMany(
        environment.databasePath,
        'SELECT id, player1Id FROM "PlayoffMatch" WHERE tournamentId = ? AND stage = ? ORDER BY tableNumber',
        tournamentId,
        stage,
      );
      for (const match of matches) {
        const form = page
          .locator("form")
          .filter({ has: page.locator(`[name="matchId"][value="${match.id}"]`) });
        await form.getByRole("radio").first().check();
        await clickAndConfirm(
          page,
          form.getByRole("button", { name: "Salva vincitore" }),
        );
        await waitForValue(
          environment.databasePath,
          'SELECT winnerId FROM "PlayoffMatch" WHERE id = ?',
          [match.id],
          (row) => row?.winnerId === match.player1Id,
        );
      }

      if (stage < 3) {
        const advanceLabel = stage === 1 ? "Genera semifinali" : "Genera finale";
        await page.getByRole("button", { name: advanceLabel }).click();
        await page
          .getByRole("region", {
            name: stage === 1 ? "Incontri semifinali" : "Incontri finale",
          })
          .waitFor();
      }
    }

    const final = readOne(
      environment.databasePath,
      'SELECT winnerId FROM "PlayoffMatch" WHERE tournamentId = ? AND stage = 3',
      tournamentId,
    );
    const champion = readOne(
      environment.databasePath,
      'SELECT firstName, lastName FROM "Player" WHERE id = ?',
      final.winnerId,
    );
    await page
      .getByText(`Campione: ${champion.lastName} ${champion.firstName}`)
      .waitFor();
  } finally {
    await browser?.close();
    await environment?.stop();
    await mock.close();
  }
});
