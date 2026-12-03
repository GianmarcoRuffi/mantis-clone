import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { chromium } from "playwright-core";
import { startMockRatingService } from "./support/mock-rating-service.mjs";
import { createTestEnvironment } from "./support/test-environment.mjs";

test("player create, edit, search and local profile persistence", async () => {
  const mock = await startMockRatingService();
  let environment;
  let browser;
  try {
    environment = await createTestEnvironment({
      ratingServiceUrl: mock.url,
      ratingToken: "fixture",
    });
    browser = await chromium.launch(
      process.env.MANTIS_TEST_BROWSER
        ? { executablePath: process.env.MANTIS_TEST_BROWSER }
        : {},
    );
    const page = await browser.newPage();
    await page.goto(`${environment.baseUrl}/players/new`);
    await page.locator('[name="firstName"]').fill("Ada");
    await page.locator('[name="lastName"]').fill("Lovelace");
    await page.locator('[name="city"]').fill("Testville");
    await page.locator('[name="dateOfBirth"]').fill("1990-12-10");
    await page.locator('[name="gender"]').selectOption("F");
    await page.locator('[name="isLocal"]').check();
    await page.getByRole("button", { name: "Salva" }).click();
    await page.waitForURL(/\/players$/);

    let db = new DatabaseSync(environment.databasePath, { readOnly: true });
    const created = db
      .prepare(
        'SELECT id, firstName, lastName, udeId, city, dateOfBirth, gender, isLocal FROM "Player" WHERE firstName = ?',
      )
      .get("Ada");
    db.close();
    assert.ok(created);
    assert.match(created.udeId, /^\d{4}[A-Z]\d{4}$/);
    assert.equal(created.city, "Testville");
    assert.equal(
      new Date(created.dateOfBirth).toISOString().slice(0, 10),
      "1990-12-10",
    );
    assert.equal(created.gender, "F");
    assert.equal(created.isLocal, 1);

    const row = page.getByRole("row").filter({ hasText: "Lovelace" });
    await row.getByRole("link", { name: "Modifica" }).click();
    await page.locator('[name="firstName"]').fill("Ada Byron");
    await page.locator('[name="city"]').fill("Oxford");
    await page.getByRole("button", { name: "Modifica" }).click();
    await page.waitForURL(/\/players$/);
    await page.locator('[name="q"]').fill("Byron Ada");
    await page.getByRole("button", { name: "Cerca" }).click();
    await page.getByRole("row").filter({ hasText: "Byron" }).waitFor();

    db = new DatabaseSync(environment.databasePath, { readOnly: true });
    const updated = db
      .prepare(
        'SELECT firstName, lastName, udeId, city, dateOfBirth, gender, isLocal FROM "Player" WHERE id = ?',
      )
      .get(created.id);
    db.close();
    assert.deepEqual({ ...updated }, {
      firstName: "Ada Byron",
      lastName: "Lovelace",
      udeId: created.udeId,
      city: "Oxford",
      dateOfBirth: created.dateOfBirth,
      gender: "F",
      isLocal: 1,
    });
  } finally {
    await browser?.close();
    await environment?.stop();
    await mock.close();
  }
});
