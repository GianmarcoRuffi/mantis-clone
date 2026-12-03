import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { readFile, readdir, rm, writeFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import os from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { chromium } from "playwright-core";
import { startMockRatingService } from "../tests/frontend/support/mock-rating-service.mjs";

const [appArgument, profileArgument] = process.argv.slice(2);
if (!appArgument || !profileArgument || process.argv.length !== 4) {
  throw new TypeError("Usage: node test-webview2.mjs <Mantis.exe> <test-profile>");
}

const appPath = path.resolve(appArgument);
const profilePath = path.resolve(profileArgument);
const expectedProfilePath = path.resolve(
  process.env.LOCALAPPDATA ?? "",
  "Mantis 2.0",
);
if (profilePath !== expectedProfilePath) {
  throw new TypeError("The WebView2 test profile must be the current disposable Mantis profile.");
}

const logPath = path.join(profilePath, "log", "avvio.log");
const configPath = path.join(profilePath, "classifica.json");
const databasePath = path.join(profilePath, "data", "mantis.db");
const testProfilePrefix = "mantis-webview2-test-";
const profileDirectoriesBefore = new Set(
  (await readdir(os.tmpdir(), { withFileTypes: true }))
    .filter((entry) => entry.isDirectory() && entry.name.startsWith(testProfilePrefix))
    .map((entry) => entry.name),
);
const mock = await startMockRatingService();
let launcher;
let launcherExit;
let browser;
let appUrl;
let debugPort;
let testFailure;
const cleanupFailures = [];

function readOne(sql, ...parameters) {
  const db = new DatabaseSync(databasePath, { readOnly: true });
  try {
    return db.prepare(sql).get(...parameters);
  } finally {
    db.close();
  }
}

async function waitForValue(sql, parameters, predicate, timeout = 20_000) {
  const deadline = Date.now() + timeout;
  let value;
  while (Date.now() < deadline) {
    try {
      value = readOne(sql, ...parameters);
      if (predicate(value)) return value;
    } catch (error) {
      if (error?.errcode !== 5) throw error;
    }
    await delay(100);
  }
  throw new Error(`Timed out waiting for installed-app database state: ${JSON.stringify(value)}`);
}

async function readLog() {
  try {
    return await readFile(logPath, "utf8");
  } catch (error) {
    if (error?.code === "ENOENT") return "";
    throw error;
  }
}

async function waitForWebViewTarget() {
  const deadline = Date.now() + 120_000;
  while (Date.now() < deadline) {
    if (launcher.exitCode !== null || launcher.signalCode !== null) {
      throw new Error(`Mantis launcher exited before WebView2 readiness (${launcher.exitCode ?? launcher.signalCode}).`);
    }
    const log = await readLog();
    if (/^MANTIS_ERROR /m.test(log)) {
      throw new Error(`Mantis reported a startup error: ${log.match(/^MANTIS_ERROR .+$/m)?.[0]}`);
    }
    const portMatch = log.match(/^MANTIS_TEST_WEBVIEW2_PORT (\d+)$/m);
    const readyMatch = log.match(/^MANTIS_READY (http:\/\/127\.0\.0\.1:\d+)\/?$/m);
    if (portMatch && readyMatch) {
      debugPort = Number(portMatch[1]);
      if (!Number.isSafeInteger(debugPort) || debugPort < 1 || debugPort > 65535) {
        throw new Error("Launcher reported an invalid WebView2 DevTools port.");
      }
      appUrl = readyMatch[1];
      const debugUrl = `http://127.0.0.1:${debugPort}`;
      try {
        const response = await fetch(`${debugUrl}/json/version`, {
          signal: AbortSignal.timeout(2000),
        });
        if (response.ok) {
          const version = await response.json();
          const websocket = new URL(version.webSocketDebuggerUrl);
          if (
            !["127.0.0.1", "localhost", "[::1]"].includes(websocket.hostname) ||
            Number(websocket.port) !== debugPort
          ) {
            throw new Error("WebView2 DevTools did not advertise its loopback endpoint.");
          }
          return { debugUrl, appUrl };
        }
      } catch (error) {
        if (error instanceof Error && error.message.includes("did not advertise")) {
          throw error;
        }
      }
    }
    await delay(250);
  }
  throw new Error("Timed out waiting for the installed WebView2 DevTools target.");
}

async function waitForAppPage(context, baseUrl) {
  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline) {
    const page = context.pages().find((candidate) => {
      try {
        return new URL(candidate.url()).origin === baseUrl;
      } catch {
        return false;
      }
    });
    if (page) return page;
    await delay(100);
  }
  throw new Error("No page from the installed Mantis WebView2 target was attached.");
}

async function clickAndConfirm(page, button) {
  await button.click();
  const dialog = page.getByRole("dialog", { name: "Conferma operazione" });
  await dialog.getByRole("button", { name: "Conferma", exact: true }).click();
}

async function createTournament(page, baseUrl) {
  await page.goto(`${baseUrl}/tournaments/new`);
  await page.locator('[name="name"]').fill("Installed WebView2 Regression");
  await page.locator('[name="gameId"]').selectOption("1");
  await page.locator('[name="format"]').selectOption("CONSTRUCTED");
  await page.locator('[name="ratingTier"]').selectOption("Local");
  await page.locator('[name="playedAt"]').fill("2024-06-10");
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

async function ensureUnavailable(url) {
  try {
    await fetch(url, { signal: AbortSignal.timeout(2000) });
  } catch (error) {
    if (error?.cause?.code === "ECONNREFUSED") return;
    throw new Error(`Could not verify endpoint shutdown: ${url}`, { cause: error });
  }
  throw new Error(`Expected endpoint to stop responding: ${url}`);
}

async function stopLauncher() {
  if (!launcher || launcher.exitCode !== null || launcher.signalCode !== null) return;
  const exitRequest = spawn(appPath, ["--exit"], {
    stdio: "ignore",
    windowsHide: true,
  });
  const exitRequestResult = await Promise.race([
    once(exitRequest, "exit").then(([code, signal]) => ({ code, signal })),
    delay(10_000).then(() => null),
  ]);
  if (!exitRequestResult) {
    exitRequest.kill();
    throw new Error("Mantis did not accept the graceful WebView2 shutdown request.");
  }
  const stopped = await Promise.race([
    launcherExit.then(() => true),
    delay(35_000).then(() => false),
  ]);
  if (!stopped) {
    launcher.kill();
    await launcherExit;
    throw new Error("Installed Mantis did not close its WebView2 window and server.");
  }
}

try {
  assert.deepEqual(
    [...profileDirectoriesBefore],
    [],
    "The disposable Windows guest must not contain stale WebView2 test profiles.",
  );
  await rm(logPath, { force: true });
  try {
    await readFile(configPath);
    throw new Error("The disposable Mantis profile already contains rating configuration.");
  } catch (error) {
    if (error?.code !== "ENOENT") throw error;
  }
  const emptyDatabase = readOne(
    'SELECT (SELECT COUNT(*) FROM "Player") AS players, (SELECT COUNT(*) FROM "Tournament") AS tournaments',
  );
  assert.deepEqual({ ...emptyDatabase }, { players: 0, tournaments: 0 });

  await writeFile(
    configPath,
    `${JSON.stringify({
      RATING_SERVICE_URL: mock.url,
      RATING_TOKEN: "mantis-webview-fixture",
    })}\n`,
    { encoding: "utf8", flag: "wx" },
  );
  mock.respondWith(200, { revision: 1 });
  launcher = spawn(appPath, [], {
    env: { ...process.env, MANTIS_TEST_WEBVIEW2: "1" },
    stdio: "ignore",
    windowsHide: true,
  });
  launcherExit = once(launcher, "exit");

  const { debugUrl } = await waitForWebViewTarget();
  browser = await chromium.connectOverCDP(debugUrl, { timeout: 30_000 });
  const context = browser.contexts()[0];
  if (!context) throw new Error("The attached WebView2 did not expose a browser context.");
  const page = await waitForAppPage(context, appUrl);
  await page.goto(appUrl);

  const tournamentId = await createTournament(page, appUrl);
  await quickEnroll(page, appUrl, tournamentId, "Ada", "Lovelace");
  await quickEnroll(page, appUrl, tournamentId, "Grace", "Hopper");
  await page.goto(`${appUrl}/tournaments/${tournamentId}?round=0`);
  await page.getByRole("button", { name: "Abbina round 1" }).click();
  await page.getByText("Abbinamenti del nuovo round generati.").waitFor();

  const match = readOne(
    'SELECT id, tableNumber, player1Id, player2Id FROM "Match" WHERE tournamentId = ? AND roundNumber = 1',
    tournamentId,
  );
  const winner = readOne(
    'SELECT firstName, lastName FROM "Player" WHERE id = ?',
    match.player1Id,
  );
  await page
    .getByRole("button", { name: `Seleziona tavolo ${match.tableNumber}` })
    .click();
  await page
    .getByRole("radio", { name: `Vince ${winner.lastName} ${winner.firstName}` })
    .click();
  await waitForValue(
    'SELECT result FROM "Match" WHERE id = ?',
    [match.id],
    (row) => row?.result === "P1_WIN",
  );

  await page.goto(`${appUrl}/tournaments/${tournamentId}?round=1`);
  await clickAndConfirm(
    page,
    page.getByRole("button", { name: "Chiudi Torneo" }),
  );
  await page.getByText("Torneo chiuso correttamente.").waitFor();
  await waitForValue(
    'SELECT progress FROM "Tournament" WHERE id = ?',
    [tournamentId],
    (row) => row?.progress === "FINISHED",
  );

  await clickAndConfirm(
    page,
    page.getByRole("button", {
      name: "Invia risultati torneo alla classifica generale",
    }),
  );
  await page.getByText("Risultati pubblicati con successo.").waitFor();
  assert.equal(mock.requests.length, 1);
  assert.equal(mock.requests[0].method, "POST");
  assert.equal(mock.requests[0].path, "/tournaments");
  assert.equal(
    mock.requests[0].authorization,
    "Bearer mantis-webview-fixture",
  );
  assert.equal(mock.requests[0].body.id, tournamentId);
  assert.deepEqual(
    mock.requests[0].body.matches,
    [[match.player1Id, match.player2Id, 1]],
  );
  const published = readOne(
    'SELECT ratingRevision, ratingPending, progress FROM "Tournament" WHERE id = ?',
    tournamentId,
  );
  assert.deepEqual({ ...published }, {
    ratingRevision: 1,
    ratingPending: null,
    progress: "FINISHED",
  });

  await page.getByLabel("Durata timer minuti").fill("1");
  await page.getByRole("button", { name: "Play timer" }).click();
  await page.waitForURL(/\/timer\?/);
  await page.getByRole("status").filter({ hasText: "Timer in corso" }).waitFor();
  await page
    .getByRole("main")
    .getByText("Tempo scaduto", { exact: true })
    .waitFor({ timeout: 75_000 });

  console.log("PASS installed WebView2 tournament, mock publication and timer expiry");
} catch (error) {
  testFailure = error;
} finally {
  if (browser) {
    try {
      await browser.close();
    } catch (error) {
      cleanupFailures.push(error);
    }
  }
  try {
    await stopLauncher();
  } catch (error) {
    cleanupFailures.push(error);
  }
  if (launcherExit) {
    try {
      await launcherExit;
    } catch (error) {
      cleanupFailures.push(error);
    }
  }
  if (appUrl) {
    try {
      await ensureUnavailable(appUrl);
    } catch (error) {
      cleanupFailures.push(error);
    }
  }
  if (debugPort) {
    try {
      await ensureUnavailable(`http://127.0.0.1:${debugPort}/json/version`);
    } catch (error) {
      cleanupFailures.push(error);
    }
  }
  try {
    await rm(configPath, { force: true });
    const remainingProfiles = (await readdir(os.tmpdir(), { withFileTypes: true }))
      .filter(
        (entry) =>
          entry.isDirectory() && entry.name.startsWith(testProfilePrefix),
      )
      .map((entry) => entry.name);
    assert.deepEqual(remainingProfiles, []);
  } catch (error) {
    cleanupFailures.push(error);
  }
  try {
    await mock.close();
  } catch (error) {
    cleanupFailures.push(error);
  }
}

if (testFailure && cleanupFailures.length) {
  throw new AggregateError([testFailure, ...cleanupFailures], "WebView2 regression and cleanup failed.");
}
if (testFailure) throw testFailure;
if (cleanupFailures.length) {
  throw new AggregateError(cleanupFailures, "WebView2 regression cleanup failed.");
}
