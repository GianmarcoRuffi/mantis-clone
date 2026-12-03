import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { test } from "node:test";
import { tmpdir } from "node:os";
import path from "node:path";
import { createTestEnvironment } from "./test-environment.mjs";
import { startMockRatingService } from "./mock-rating-service.mjs";

test("the rating mock records a request and returns its queued response", async () => {
  const mock = await startMockRatingService();
  try {
    mock.respondWith(201, { receipt: "fixture-receipt", revision: 4 });

    const response = await fetch(`${mock.url}/tournaments`, {
      method: "POST",
      headers: {
        authorization: "Bearer fixture",
        "content-type": "application/json",
      },
      body: JSON.stringify({ tournamentId: "mock-tournament" }),
    });

    assert.equal(response.status, 201);
    assert.deepEqual(await response.json(), {
      receipt: "fixture-receipt",
      revision: 4,
    });
    assert.deepEqual(mock.requests, [
      {
        method: "POST",
        path: "/tournaments",
        authorization: "Bearer fixture",
        body: { tournamentId: "mock-tournament" },
      },
    ]);
  } finally {
    await mock.close();
  }
});

test("the mock fails closed when no response is queued", async () => {
  const mock = await startMockRatingService();
  try {
    const response = await fetch(`${mock.url}/tournaments`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{}",
    });

    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), { error: "No mock response queued" });
    assert.equal(mock.requests.length, 1);
  } finally {
    await mock.close();
  }
});

test("the rating mock can drop a connection before a retry", async () => {
  const mock = await startMockRatingService();
  try {
    mock.disconnectNextRequest();
    await assert.rejects(
      fetch(`${mock.url}/tournaments`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ tournamentId: "retry-tournament" }),
      }),
    );
    assert.equal(mock.requests.length, 1);

    mock.respondWith(200, { revision: 1 });
    const retry = await fetch(`${mock.url}/tournaments`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ tournamentId: "retry-tournament" }),
    });
    assert.equal(retry.status, 200);
    assert.deepEqual(await retry.json(), { revision: 1 });
    assert.equal(mock.requests.length, 2);
  } finally {
    await mock.close();
  }
});

test("the application refuses a non-loopback rating endpoint", async () => {
  let environment;
  let error;
  try {
    environment = await createTestEnvironment({
      ratingServiceUrl: "https://ratings.example",
      ratingToken: "fixture",
    });
  } catch (caught) {
    error = caught;
  } finally {
    if (environment) await environment.stop();
  }

  assert.ok(error instanceof TypeError);
  assert.match(error.message, /HTTP loopback URL/);
});

test("the application requires a non-empty fixture token", async () => {
  let environment;
  let error;
  try {
    environment = await createTestEnvironment({
      ratingServiceUrl: "http://127.0.0.1:12345",
      ratingToken: "",
    });
  } catch (caught) {
    error = caught;
  } finally {
    if (environment) await environment.stop();
  }

  assert.ok(error instanceof TypeError);
  assert.match(error.message, /non-empty test fixture/);
});

test("the application uses and removes a disposable database", async () => {
  const mock = await startMockRatingService();
  let environment;
  try {
    environment = await createTestEnvironment({
      ratingServiceUrl: mock.url,
      ratingToken: "fixture",
    });
    assert.equal(path.dirname(environment.databasePath).startsWith(tmpdir()), true);
    assert.notEqual(
      path.resolve(environment.databasePath),
      path.resolve("prisma/test.db"),
    );
    assert.equal((await fetch(environment.baseUrl)).status, 200);
  } finally {
    if (environment) await environment.stop();
    await mock.close();
  }

  assert.equal(existsSync(environment.databasePath), false);
  await assert.rejects(fetch(environment.baseUrl));
});
