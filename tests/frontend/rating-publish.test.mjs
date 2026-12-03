import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { chromium } from "playwright-core";
import { startMockRatingService } from "./support/mock-rating-service.mjs";
import { createTestEnvironment } from "./support/test-environment.mjs";

const mockOptions = { ratingToken: "fixture" };

function readOne(databasePath, sql, ...parameters) {
  const db = new DatabaseSync(databasePath, { readOnly: true });
  try {
    return db.prepare(sql).get(...parameters);
  } finally {
    db.close();
  }
}

function readMany(databasePath, sql, ...parameters) {
  const db = new DatabaseSync(databasePath, { readOnly: true });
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

async function waitForRequestCount(mock, count) {
  const deadline = Date.now() + 10_000;
  while (Date.now() < deadline) {
    if (mock.requests.length >= count) return;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error(`Expected ${count} rating requests; received ${mock.requests.length}`);
}

async function clickAndConfirm(page, button) {
  await button.click();
  const dialog = page.getByRole("dialog", { name: "Conferma operazione" });
  await dialog.getByRole("button", { name: "Conferma", exact: true }).click();
}

async function createPlayer(page, baseUrl) {
  await page.goto(`${baseUrl}/players/new`);
  await page.locator('[name="firstName"]').fill("Ada");
  await page.locator('[name="lastName"]').fill("Lovelace");
  await page.locator('[name="udeId"]').fill("123456789");
  await page.locator('[name="city"]').fill("Private Town");
  await page
    .locator('[name="primaryEmail"]')
    .fill("ada.private@example.test");
  await page.locator('[name="dateOfBirth"]').fill("1990-12-10");
  await page.getByRole("button", { name: "Salva" }).click();
  await page.waitForURL(/\/players$/);
}

async function createTournament(page, baseUrl) {
  await page.goto(`${baseUrl}/tournaments/new`);
  await page.locator('[name="name"]').fill("Rating Publish UI Regression");
  await page.locator('[name="gameId"]').selectOption("1");
  await page.locator('[name="format"]').selectOption("CONSTRUCTED");
  await page.locator('[name="ratingTier"]').selectOption("Local");
  await page.locator('[name="playedAt"]').fill("2026-03-04");
  await page.locator('[name="roundCountMode"]').selectOption("MANUAL");
  await page.locator('[name="roundCount"]').fill("1");
  await page.getByRole("button", { name: "Crea" }).click();
  await page.waitForURL(/\/tournaments\/c[a-z0-9]+/);
  return new URL(page.url()).pathname.split("/").at(-1);
}

async function enrollExistingPlayer(page, baseUrl, tournamentId) {
  await page.goto(`${baseUrl}/tournaments/${tournamentId}?tab=players`);
  await page.getByLabel("Cerca giocatore da iscrivere").fill("Lovelace Ada");
  await page
    .getByLabel("Giocatore da iscrivere", { exact: true })
    .selectOption({ index: 1 });
  await page.getByRole("button", { name: "Iscrivi", exact: true }).click();
  await page.getByText("Giocatore iscritto correttamente al torneo.").waitFor();
}

async function enrollQuickPlayer(page, baseUrl, tournamentId) {
  await page.goto(`${baseUrl}/tournaments/${tournamentId}?tab=players`);
  const form = page
    .locator("form")
    .filter({ has: page.locator('[name="firstName"]') });
  await form.locator('[name="firstName"]').fill("Grace");
  await form.locator('[name="lastName"]').fill("Hopper");
  await form.getByRole("button", { name: "Crea e Iscrivi" }).click();
  await page
    .getByText("Nuovo giocatore creato e iscritto correttamente.")
    .waitFor();
}

test("closed tournament publishes only to the loopback mock and retries the same payload", async () => {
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
    await createPlayer(page, environment.baseUrl);
    const tournamentId = await createTournament(page, environment.baseUrl);
    await enrollExistingPlayer(page, environment.baseUrl, tournamentId);
    await enrollQuickPlayer(page, environment.baseUrl, tournamentId);

    await page.goto(`${environment.baseUrl}/tournaments/${tournamentId}?round=0`);
    await page.getByRole("button", { name: "Abbina round 1" }).click();
    await page.getByText("Abbinamenti del nuovo round generati.").waitFor();
    const match = readOne(
      environment.databasePath,
      'SELECT id, tableNumber, player1Id, player2Id FROM "Match" WHERE tournamentId = ? AND roundNumber = 1',
      tournamentId,
    );
    await page
      .getByRole("button", { name: `Seleziona tavolo ${match.tableNumber}` })
      .click();
    const winner = readOne(
      environment.databasePath,
      'SELECT firstName, lastName FROM "Player" WHERE id = ?',
      match.player1Id,
    );
    await page
      .getByRole("radio", { name: `Vince ${winner.lastName} ${winner.firstName}` })
      .click();
    await waitForValue(
      environment.databasePath,
      'SELECT result FROM "Match" WHERE id = ?',
      [match.id],
      (row) => row?.result === "P1_WIN",
    );

    assert.equal(
      await page
        .getByRole("button", {
          name: "Invia risultati torneo alla classifica generale",
        })
        .count(),
      0,
    );
    await page.goto(`${environment.baseUrl}/tournaments/${tournamentId}?round=1`);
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

    await mock.disconnectNextRequest();
    mock.respondWith(401, { error: "Unauthorized" });
    mock.respondWith(403, { error: "Forbidden" });
    mock.respondWith(200, { revision: 1 });

    await page
      .getByRole("button", {
        name: "Invia risultati torneo alla classifica generale",
      })
      .click();
    const initialConfirmation = page.getByRole("dialog", {
      name: "Conferma operazione",
    });
    await initialConfirmation.getByRole("button", {
      name: "Annulla",
      exact: true,
    }).click();
    assert.equal(mock.requests.length, 0);
    assert.equal(
      readOne(
        environment.databasePath,
        'SELECT ratingPending FROM "Tournament" WHERE id = ?',
        tournamentId,
      ).ratingPending,
      null,
    );

    await clickAndConfirm(
      page,
      page.getByRole("button", {
        name: "Invia risultati torneo alla classifica generale",
      }),
    );
    await waitForRequestCount(mock, 1);
    await page
      .getByText("Errore di trasmissione: risultati conservati e invio ripetibile.")
      .waitFor();
    const pendingPayload = readOne(
      environment.databasePath,
      'SELECT ratingPending FROM "Tournament" WHERE id = ?',
      tournamentId,
    ).ratingPending;
    assert.ok(pendingPayload);
    assert.equal(
      JSON.stringify(mock.requests[0].body),
      pendingPayload,
    );
    assert.equal(
      await page.getByRole("button", { name: "Riapri Torneo" }).isDisabled(),
      true,
    );

    await clickAndConfirm(
      page,
      page.getByRole("button", { name: "Riprova invio" }),
    );
    await waitForRequestCount(mock, 2);
    const tokenDialog = () =>
      page.getByRole("dialog", { name: "Configura token classifica" });
    await tokenDialog().waitFor();
    await tokenDialog().getByLabel("Token Bearer").fill("corrected-token");
    await tokenDialog().getByRole("button", { name: "Salva e invia" }).click();
    await waitForRequestCount(mock, 3);
    await waitForValue(
      environment.databasePath,
      'SELECT ratingPending FROM "Tournament" WHERE id = ?',
      [tournamentId],
      (row) => row?.ratingPending === pendingPayload,
    );
    await tokenDialog().waitFor();
    await tokenDialog().getByLabel("Token Bearer").fill("final-token");
    await tokenDialog().getByRole("button", { name: "Salva e invia" }).click();
    await waitForRequestCount(mock, 4);
    await page.getByText("Risultati pubblicati con successo.").waitFor();

    assert.deepEqual(
      mock.requests.map((request) => request.authorization),
      [
        "Bearer fixture",
        "Bearer fixture",
        "Bearer corrected-token",
        "Bearer final-token",
      ],
    );
    for (const request of mock.requests.slice(1)) {
      assert.deepEqual(request.body, mock.requests[0].body);
      assert.equal(JSON.stringify(request.body), pendingPayload);
    }
    assert.deepEqual(
      mock.requests.map(({ method, path: requestPath }) => [method, requestPath]),
      Array.from({ length: 4 }, () => ["POST", "/tournaments"]),
    );

    const payload = mock.requests[0].body;
    assert.deepEqual(Object.keys(payload), [
      "version",
      "id",
      "tier",
      "date",
      "players",
      "matches",
      "base",
    ]);
    assert.equal(payload.version, 1);
    assert.equal(payload.id, tournamentId);
    assert.equal(payload.tier, "Local");
    assert.equal(payload.date, "2026-03-04");
    assert.equal(payload.base, 0);
    assert.deepEqual(
      payload.matches,
      [[match.player1Id, match.player2Id, 1]],
    );
    assert.ok(
      payload.players.some(
        (player) =>
          player.name === "Lovelace Ada" &&
          player.official === "123456789",
      ),
    );
    assert.ok(
      payload.players.some(
        (player) => player.name === "Hopper Grace" && player.temporary,
      ),
    );
    assert.ok(
      payload.players.every((player) =>
        Object.keys(player).every((key) =>
          ["local", "name", "official", "link", "temporary"].includes(key),
        ),
      ),
    );
    assert.equal(JSON.stringify(payload).includes("Private Town"), false);
    assert.equal(JSON.stringify(payload).includes("ada.private@example.test"), false);

    assert.deepEqual(
      { ...readOne(
        environment.databasePath,
        'SELECT progress, ratingRevision, ratingPending, ratingConflict, ratingReceipt FROM "Tournament" WHERE id = ?',
        tournamentId,
      ) },
      {
        progress: "FINISHED",
        ratingRevision: 1,
        ratingPending: null,
        ratingConflict: null,
        ratingReceipt: pendingPayload,
      },
    );
    assert.equal(readMany(
      environment.databasePath,
      'SELECT id FROM "Match" WHERE tournamentId = ?',
      tournamentId,
    ).length, 1);

    await page.getByRole("button", { name: "Riapri Torneo" }).click();
    await waitForValue(
      environment.databasePath,
      'SELECT progress FROM "Tournament" WHERE id = ?',
      [tournamentId],
      (row) => row?.progress === "ACTIVE",
    );
    await page.goto(`${environment.baseUrl}/tournaments/${tournamentId}?round=1`);
    const unlockHistory = page.getByRole("button", { name: /Sblocca modifica/ });
    if (await unlockHistory.count()) await unlockHistory.click();
    const loser = readOne(
      environment.databasePath,
      'SELECT firstName, lastName FROM "Player" WHERE id = ?',
      match.player2Id,
    );
    await page
      .getByRole("radio", { name: `Vince ${loser.lastName} ${loser.firstName}` })
      .click();
    await waitForValue(
      environment.databasePath,
      'SELECT result FROM "Match" WHERE id = ?',
      [match.id],
      (row) => row?.result === "P2_WIN",
    );
    await page.goto(`${environment.baseUrl}/tournaments/${tournamentId}?round=1`);
    await clickAndConfirm(
      page,
      page.getByRole("button", { name: "Chiudi Torneo" }),
    );
    await waitForValue(
      environment.databasePath,
      'SELECT progress FROM "Tournament" WHERE id = ?',
      [tournamentId],
      (row) => row?.progress === "FINISHED",
    );

    mock.respondWith(409, { revision: 5 });
    mock.respondWith(200, { revision: 6 });
    await clickAndConfirm(
      page,
      page.getByRole("button", { name: "Modifica risultati classifica" }),
    );
    await waitForRequestCount(mock, 5);
    await page.getByText("Conflitto di revisione online: verifica i risultati prima della rettifica.").waitFor();
    const conflict = readOne(
      environment.databasePath,
      'SELECT ratingPending, ratingConflict FROM "Tournament" WHERE id = ?',
      tournamentId,
    );
    assert.equal(conflict.ratingConflict, 5);
    const conflictPayload = JSON.parse(conflict.ratingPending);
    assert.equal(conflictPayload.base, 1);
    assert.deepEqual(conflictPayload.matches, [
      [match.player1Id, match.player2Id, 0],
    ]);

    await page.getByRole("button", { name: "Conferma riconciliazione" }).click();
    const reconciliationDialog = page.getByRole("dialog", {
      name: "Conferma operazione",
    });
    await reconciliationDialog
      .getByText("Confermare la pubblicazione sulla revisione online 5?")
      .waitFor();
    await reconciliationDialog
      .getByRole("button", { name: "Annulla", exact: true })
      .click();
    assert.equal(mock.requests.length, 5);
    assert.equal(
      readOne(
        environment.databasePath,
        'SELECT ratingConflict FROM "Tournament" WHERE id = ?',
        tournamentId,
      ).ratingConflict,
      5,
    );

    await clickAndConfirm(
      page,
      page.getByRole("button", { name: "Conferma riconciliazione" }),
    );
    await waitForRequestCount(mock, 6);
    await page.getByText("Risultati pubblicati con successo.").waitFor();
    assert.deepEqual(
      mock.requests[5].body,
      { ...mock.requests[4].body, base: 5 },
    );
    assert.equal(mock.requests[5].authorization, "Bearer final-token");
    assert.deepEqual(
      { ...readOne(
        environment.databasePath,
        'SELECT progress, ratingRevision, ratingPending, ratingConflict, ratingReceipt FROM "Tournament" WHERE id = ?',
        tournamentId,
      ) },
      {
        progress: "FINISHED",
        ratingRevision: 6,
        ratingPending: null,
        ratingConflict: null,
        ratingReceipt: JSON.stringify(mock.requests[5].body),
      },
    );
  } finally {
    await browser?.close();
    await environment?.stop();
    await mock.close();
  }
});
