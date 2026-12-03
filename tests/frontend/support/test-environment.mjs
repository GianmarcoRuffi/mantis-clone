import { spawn } from "node:child_process";
import { createServer } from "node:net";
import {
  mkdtemp,
  mkdir,
  rm,
} from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const prismaCli = path.join(root, "node_modules", "prisma", "build", "index.js");
const nextCli = path.join(root, "node_modules", "next", "dist", "bin", "next");

function assertLoopbackHttpUrl(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new TypeError("ratingServiceUrl must be an HTTP loopback URL");
  }
  if (
    url.protocol !== "http:" ||
    url.hostname !== "127.0.0.1" ||
    url.username !== "" ||
    url.password !== ""
  ) {
    throw new TypeError("ratingServiceUrl must be an HTTP loopback URL");
  }
}

function getChildEnvironment(overrides) {
  const inheritedNames = [
    "PATH",
    "HOME",
    "USERPROFILE",
    "APPDATA",
    "LOCALAPPDATA",
    "SystemRoot",
    "WINDIR",
    "TEMP",
    "TMP",
    "TMPDIR",
    "LANG",
    "LC_ALL",
  ];
  const environment = Object.fromEntries(
    inheritedNames
      .filter((name) => process.env[name] !== undefined)
      .map((name) => [name, process.env[name]]),
  );
  return { ...environment, ...overrides };
}

function run(file, args, options) {
  return new Promise((resolve, reject) => {
    const child = spawn(file, args, {
      ...options,
      shell: false,
      stdio: ["ignore", "pipe", "pipe"],
    });
    let output = "";
    const keepTail = (chunk) => {
      output = `${output}${chunk}`.slice(-8000);
    };
    child.stdout.setEncoding("utf8").on("data", keepTail);
    child.stderr.setEncoding("utf8").on("data", keepTail);
    child.once("error", reject);
    child.once("exit", (code, signal) => {
      if (code === 0) {
        resolve();
      } else {
        reject(
          new Error(
            `${path.basename(file)} exited with ${signal ?? code}: ${output.trim()}`,
          ),
        );
      }
    });
  });
}

function getFreePort() {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (!address || typeof address === "string") {
        server.close(() => reject(new Error("Could not allocate a test port")));
        return;
      }
      server.close((error) => (error ? reject(error) : resolve(address.port)));
    });
  });
}

function delay(milliseconds) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

export async function createTestEnvironment({
  ratingServiceUrl,
  ratingToken,
} = {}) {
  assertLoopbackHttpUrl(ratingServiceUrl);
  if (typeof ratingToken !== "string" || ratingToken.length === 0) {
    throw new TypeError("ratingToken must be a non-empty test fixture");
  }

  const temporaryDirectory = await mkdtemp(
    path.join(os.tmpdir(), "mantis-frontend-test-"),
  );
  const dataDirectory = path.join(temporaryDirectory, "data");
  const databasePath = path.join(dataDirectory, "mantis.db");
  const resolvedConfigDir = path.join(temporaryDirectory, "config");
  await Promise.all([mkdir(dataDirectory), mkdir(resolvedConfigDir)]);

  const commonEnvironment = getChildEnvironment({
    DATABASE_URL: `file:${databasePath}`,
    MANTIS_CONFIG_DIR: resolvedConfigDir,
    NEXT_TELEMETRY_DISABLED: "1",
  });
  try {
    await run(
      process.execPath,
      [prismaCli, "migrate", "deploy", "--schema", path.join(root, "prisma", "schema.prisma")],
      { cwd: root, env: commonEnvironment },
    );

    const port = await getFreePort();
    const baseUrl = `http://127.0.0.1:${port}`;
    const serverEnvironment = getChildEnvironment({
      ...commonEnvironment,
      DATABASE_URL: `file:${databasePath}`,
      MANTIS_CONFIG_DIR: resolvedConfigDir,
      NEXT_TELEMETRY_DISABLED: "1",
      RATING_SERVICE_URL: ratingServiceUrl,
      RATING_TOKEN: ratingToken,
    });
    const child = spawn(
      process.execPath,
      [nextCli, "dev", "--hostname", "127.0.0.1", "--port", String(port)],
      {
        cwd: root,
        env: serverEnvironment,
        shell: false,
        stdio: ["ignore", "pipe", "pipe"],
      },
    );
    let output = "";
    const keepTail = (chunk) => {
      output = `${output}${chunk}`.slice(-8000);
    };
    child.stdout.setEncoding("utf8").on("data", keepTail);
    child.stderr.setEncoding("utf8").on("data", keepTail);
    const exitPromise = new Promise((resolve) => {
      child.once("exit", (code, signal) => resolve({ code, signal }));
    });
    const stop = async () => {
      if (child.exitCode === null && child.signalCode === null) {
        child.kill("SIGTERM");
        const exited = await Promise.race([
          exitPromise.then(() => true),
          delay(5000).then(() => false),
        ]);
        if (!exited) {
          child.kill("SIGKILL");
          await exitPromise;
        }
      }
      await rm(temporaryDirectory, { recursive: true, force: true });
    };

    try {
      const deadline = Date.now() + 60_000;
      let lastReadinessError;
      while (Date.now() < deadline) {
        const exit = await Promise.race([
          exitPromise,
          delay(100).then(() => null),
        ]);
        if (exit) {
          throw new Error(
            `Next exited before readiness (${exit.signal ?? exit.code}): ${output.trim()}`,
          );
        }
        try {
          const response = await fetch(baseUrl);
          if (response.ok) {
            return { baseUrl, databasePath, stop };
          }
          lastReadinessError = new Error(`Next responded with HTTP ${response.status}`);
        } catch (error) {
          lastReadinessError = error;
        }
        await delay(100);
      }
      throw new Error(
        `Next was not ready at ${baseUrl}: ${lastReadinessError?.message ?? "readiness timeout"}; ${output.trim()}`,
      );
    } catch (error) {
      await stop();
      throw error;
    }
  } catch (error) {
    await rm(temporaryDirectory, { recursive: true, force: true });
    throw error;
  }
}
