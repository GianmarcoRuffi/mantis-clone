import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import { tmpdir } from "node:os";
import path from "node:path";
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

async function clickConfirmation(page, title, action = "Conferma") {
  const dialog = page.getByRole("dialog", { name: title });
  await dialog.getByRole("button", { name: action, exact: true }).click();
}

async function readDownload(download) {
  const stream = await download.createReadStream();
  const chunks = [];
  for await (const chunk of stream) chunks.push(chunk);
  return Buffer.concat(chunks);
}

async function assertPdfResponse(page, baseUrl, href) {
  const response = await page.request.get(new URL(href, baseUrl).toString());
  assert.equal(response.status(), 200);
  assert.match(response.headers()["content-type"], /^application\/pdf\b/);
  const bytes = await response.body();
  assert.equal(bytes.subarray(0, 5).toString("ascii"), "%PDF-");
}

async function createQuickTournament(page, baseUrl, name) {
  await page.goto(`${baseUrl}/tournaments/new`);
  await page.locator('[name="name"]').fill(name);
  await page.locator('[name="gameId"]').selectOption("1");
  await page.locator('[name="format"]').selectOption("CONSTRUCTED");
  await page.locator('[name="ratingTier"]').selectOption("Local");
  await page.locator('[name="playedAt"]').fill("2026-03-04");
  await page.locator('[name="type"]').selectOption("SWISS");
  await page.locator('[name="roundCountMode"]').selectOption("MANUAL");
  await page.locator('[name="roundCount"]').fill("1");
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

test("catalog import preview, confirmation, deduplication, export and SQLite backup", async () => {
  const mock = await startMockRatingService();
  let environment;
  let browser;
  let backupDirectory;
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
    const page = await browser.newPage({ acceptDownloads: true });

    await page.goto(`${environment.baseUrl}/players/new`);
    await page.locator('[name="firstName"]').fill("Private");
    await page.locator('[name="lastName"]').fill("Profile");
    await page.locator('[name="udeId"]').fill("123456789");
    await page.locator('[name="city"]').fill("Private Town");
    await page.locator('[name="primaryEmail"]').fill("private@example.test");
    await page.locator('[name="dateOfBirth"]').fill("1990-12-10");
    await page.getByRole("button", { name: "Salva" }).click();
    await page.waitForURL(/\/players$/);

    const catalog = {
      version: 1,
      players: [
        { firstName: "Imported", lastName: "Player", udeId: "987654321" },
        { firstName: "Overwrite", lastName: "Attempt", udeId: "123456789" },
      ],
      tournaments: [
        {
          sourceId: "frontend-catalog-tournament",
          name: "Imported Catalog Tournament",
          date: "2025-02-01",
          type: "SWISS",
          format: "CONSTRUCTED",
          gameId: 1,
          roundCount: 3,
          location: "Catalog Hall",
        },
      ],
    };
    await page.goto(`${environment.baseUrl}/data`);
    await page
      .locator('input[type="file"][name="catalog"]')
      .setInputFiles({
        name: "fixture-catalog.json",
        mimeType: "application/json",
        buffer: Buffer.from(JSON.stringify(catalog)),
      });
    await page.getByRole("button", { name: "Anteprima catalogo" }).click();
    await page
      .getByText("Giocatori da inserire: 1 · già presenti: 1")
      .waitFor();
    await page
      .getByText("Tornei da inserire: 1 · già presenti: 0")
      .waitFor();
    assert.equal(
      readOne(
        environment.databasePath,
        'SELECT COUNT(*) AS count FROM "Player"',
      ).count,
      1,
    );
    assert.equal(
      readOne(
        environment.databasePath,
        'SELECT COUNT(*) AS count FROM "Tournament"',
      ).count,
      0,
    );

    await page.getByRole("button", { name: "Importa catalogo" }).click();
    await clickConfirmation(page, "Conferma importazione", "Annulla");
    assert.equal(
      readOne(
        environment.databasePath,
        'SELECT COUNT(*) AS count FROM "Player"',
      ).count,
      1,
    );
    await page.getByText("Giocatori da inserire: 1 · già presenti: 1").waitFor();

    await page.getByRole("button", { name: "Importa catalogo" }).click();
    await clickConfirmation(page, "Conferma importazione");
    await page
      .getByText(/Import completato\. Giocatori inseriti: 1; già presenti: 1\./)
      .waitFor();
    assert.deepEqual(
      { ...readOne(
        environment.databasePath,
        'SELECT firstName, lastName, city, primaryEmail FROM "Player" WHERE udeId = ?',
        "123456789",
      ) },
      {
        firstName: "Private",
        lastName: "Profile",
        city: "Private Town",
        primaryEmail: "private@example.test",
      },
    );
    assert.equal(
      readOne(
        environment.databasePath,
        'SELECT COUNT(*) AS count FROM "Player"',
      ).count,
      2,
    );
    assert.equal(
      readOne(
        environment.databasePath,
        'SELECT COUNT(*) AS count FROM "Tournament" WHERE legacySourceId = ?',
        "frontend-catalog-tournament",
      ).count,
      1,
    );

    await page.getByRole("button", { name: "Anteprima catalogo" }).click();
    await page
      .getByText("Giocatori da inserire: 0 · già presenti: 2")
      .waitFor();
    await page
      .getByText("Tornei da inserire: 0 · già presenti: 1")
      .waitFor();
    await page.getByRole("button", { name: "Importa catalogo" }).click();
    await clickConfirmation(page, "Conferma importazione");
    await page
      .getByText(/Import completato\. Giocatori inseriti: 0; già presenti: 2\./)
      .waitFor();
    assert.equal(
      readOne(
        environment.databasePath,
        'SELECT COUNT(*) AS count FROM "Player"',
      ).count,
      2,
    );
    assert.equal(
      readOne(
        environment.databasePath,
        'SELECT COUNT(*) AS count FROM "Tournament"',
      ).count,
      1,
    );

    const exportReady = page.waitForEvent("download");
    await page.getByRole("link", { name: "Esporta catalogo JSON" }).click();
    const exportDownload = await exportReady;
    assert.equal(exportDownload.suggestedFilename(), "mantis-catalog-v1.json");
    const exported = JSON.parse((await readDownload(exportDownload)).toString("utf8"));
    const privateProfile = exported.players.find(
      (player) => player.udeId === "123456789",
    );
    assert.deepEqual(privateProfile, {
      firstName: "Private",
      lastName: "Profile",
      udeId: "123456789",
    });
    assert.deepEqual(Object.keys(exported.tournaments[0]).sort(), [
      "date",
      "format",
      "gameId",
      "location",
      "name",
      "roundCount",
      "sourceId",
      "type",
    ]);

    backupDirectory = await mkdtemp(path.join(tmpdir(), "mantis-ui-backup-"));
    const backupReady = page.waitForEvent("download");
    await page.getByRole("button", { name: "Scarica backup SQLite" }).click();
    await clickConfirmation(page, "Conferma backup SQLite");
    const backupDownload = await backupReady;
    assert.match(backupDownload.suggestedFilename(), /^mantis-backup-.*\.db$/);
    const backupPath = path.join(backupDirectory, "downloaded.db");
    await writeFile(backupPath, await readDownload(backupDownload));
    const backup = new DatabaseSync(backupPath, { readOnly: true });
    try {
      assert.equal(backup.prepare("PRAGMA integrity_check").get().integrity_check, "ok");
      assert.deepEqual(backup.prepare("PRAGMA foreign_key_check").all(), []);
      assert.equal(
        backup
          .prepare('SELECT primaryEmail FROM "Player" WHERE udeId = ?')
          .get("123456789").primaryEmail,
        "private@example.test",
      );
    } finally {
      backup.close();
    }
  } finally {
    await browser?.close();
    await environment?.stop();
    await mock.close();
    if (backupDirectory) await rm(backupDirectory, { recursive: true, force: true });
  }
});

test("tournament roster, pairing and standings links return valid PDFs", async () => {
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
    const tournamentId = await createQuickTournament(
      page,
      environment.baseUrl,
      "PDF UI Regression",
    );
    await quickEnroll(page, environment.baseUrl, tournamentId, "Ada", "Lovelace");
    await quickEnroll(page, environment.baseUrl, tournamentId, "Grace", "Hopper");

    await page.goto(`${environment.baseUrl}/tournaments/${tournamentId}?round=0`);
    await page.getByRole("button", { name: "Abbina round 1" }).click();
    await page.getByText("Abbinamenti del nuovo round generati.").waitFor();
    const match = readOne(
      environment.databasePath,
      'SELECT id, tableNumber, player1Id FROM "Match" WHERE tournamentId = ? AND roundNumber = 1',
      tournamentId,
    );
    const winner = readOne(
      environment.databasePath,
      'SELECT firstName, lastName FROM "Player" WHERE id = ?',
      match.player1Id,
    );
    await page.getByRole("button", { name: `Seleziona tavolo ${match.tableNumber}` }).click();
    await page
      .getByRole("radio", { name: `Vince ${winner.lastName} ${winner.firstName}` })
      .click();

    const deadline = Date.now() + 10_000;
    while (
      readOne(
        environment.databasePath,
        'SELECT result FROM "Match" WHERE id = ?',
        match.id,
      ).result !== "P1_WIN" &&
      Date.now() < deadline
    ) {
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    assert.equal(
      readOne(
        environment.databasePath,
        'SELECT result FROM "Match" WHERE id = ?',
        match.id,
      ).result,
      "P1_WIN",
    );

    await page.goto(`${environment.baseUrl}/tournaments/${tournamentId}?round=1`);
    await page.getByRole("button", { name: "Classifica finale" }).click();
    const finalizedDeadline = Date.now() + 10_000;
    while (
      readOne(
        environment.databasePath,
        'SELECT swissFinalized FROM "Tournament" WHERE id = ?',
        tournamentId,
      ).swissFinalized !== 1 &&
      Date.now() < finalizedDeadline
    ) {
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    assert.equal(
      readOne(
        environment.databasePath,
        'SELECT swissFinalized FROM "Tournament" WHERE id = ?',
        tournamentId,
      ).swissFinalized,
      1,
    );

    await page.goto(`${environment.baseUrl}/tournaments/${tournamentId}?tab=players`);
    const rosterHref = await page
      .getByRole("link", { name: "Stampa elenco iscritti PDF" })
      .getAttribute("href");
    await assertPdfResponse(page, environment.baseUrl, rosterHref);

    await page.goto(`${environment.baseUrl}/tournaments/${tournamentId}?round=1`);
    const pairingHref = await page
      .getByRole("link", { name: "Scarica abbinamenti PDF" })
      .getAttribute("href");
    const standingsHref = await page
      .getByRole("link", { name: "Scarica classifica PDF" })
      .getAttribute("href");
    await assertPdfResponse(page, environment.baseUrl, pairingHref);
    await assertPdfResponse(page, environment.baseUrl, standingsHref);
  } finally {
    await browser?.close();
    await environment?.stop();
    await mock.close();
  }
});
