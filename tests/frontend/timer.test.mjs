import assert from "node:assert/strict";
import { test } from "node:test";
import { chromium } from "playwright-core";
import { startMockRatingService } from "./support/mock-rating-service.mjs";
import { createTestEnvironment } from "./support/test-environment.mjs";

const mockOptions = { ratingToken: "fixture" };

async function createTournament(page, baseUrl) {
  await page.goto(`${baseUrl}/tournaments/new`);
  await page.locator('[name="name"]').fill("Timer UI Regression");
  await page.locator('[name="gameId"]').selectOption("1");
  await page.locator('[name="format"]').selectOption("CONSTRUCTED");
  await page.locator('[name="ratingTier"]').selectOption("Local");
  await page.locator('[name="playedAt"]').fill("2026-03-04");
  await page.getByRole("button", { name: "Crea" }).click();
  await page.waitForURL(/\/tournaments\/c[a-z0-9]+/);
  return new URL(page.url()).pathname.split("/").at(-1);
}

test("timer validates input, counts down to expiry and restores after navigation", async () => {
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
    const tournamentId = await createTournament(page, environment.baseUrl);

    await page.getByLabel("Durata timer minuti").fill("0");
    await page.getByRole("button", { name: "Play timer" }).click();
    const validationDialog = page.getByRole("dialog", {
      name: "Controlla i dati inseriti",
    });
    await validationDialog
      .getByText("Durata (minuti): il valore non è valido.")
      .waitFor();
    await validationDialog
      .getByRole("button", { name: "Chiudi", exact: true })
      .click();
    assert.match(page.url(), new RegExp(`/tournaments/${tournamentId}`));
    assert.equal(await page.getByText("Timer torneo:").count(), 0);

    const invalidTimer = await page.goto(
      `${environment.baseUrl}/timer?tournamentId=${tournamentId}&endsAt=not-a-number`,
    );
    assert.equal(invalidTimer.status(), 404);
    await page.goto(`${environment.baseUrl}/tournaments/${tournamentId}`);

    await page.clock.install({ time: new Date() });
    await page.getByLabel("Durata timer minuti").fill("1");
    await page.getByRole("button", { name: "Play timer" }).click();
    await page.waitForURL(/\/timer\?/);
    await page.getByRole("heading", { name: "Timer torneo" }).waitFor();
    await page.getByRole("link", { name: "Torna al torneo" }).waitFor();
    await page.getByRole("status").filter({ hasText: "Timer in corso" }).waitFor();
    const remaining = page.getByLabel("Tempo rimanente");
    assert.match(await remaining.innerText(), /^(?:00:5[89]|01:00)$/);

    await page.clock.fastForward(59_000);
    const expiredMessage = page
      .getByRole("main")
      .getByText("Tempo scaduto", { exact: true });
    await expiredMessage.waitFor();
    assert.equal(await remaining.innerText(), "00:00");
    await page.reload();
    await page
      .getByRole("main")
      .getByText("Tempo scaduto", { exact: true })
      .waitFor();
    assert.equal(await remaining.innerText(), "00:00");

    await page.getByRole("link", { name: "Torna al torneo" }).click();
    await page.locator("aside[role='status']").getByText("Tempo scaduto").waitFor();
  } finally {
    await browser?.close();
    await environment?.stop();
    await mock.close();
  }
});
