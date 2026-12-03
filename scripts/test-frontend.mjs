import { spawn } from "node:child_process";
import { readdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const testsRoot = path.join(root, "tests", "frontend");

async function findTests(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const tests = [];
  for (const entry of entries) {
    const entryPath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      tests.push(...(await findTests(entryPath)));
    } else if (entry.isFile() && entry.name.endsWith(".test.mjs")) {
      tests.push(entryPath);
    }
  }
  return tests.sort();
}

const testFiles = await findTests(testsRoot);
if (testFiles.length === 0) {
  throw new Error(`No frontend tests found under ${testsRoot}`);
}

const child = spawn(
  process.execPath,
  ["--test", "--test-concurrency=1", ...testFiles],
  {
    cwd: root,
    env: process.env,
    shell: false,
    stdio: "inherit",
  },
);
child.once("error", (error) => {
  console.error(`Could not start frontend tests: ${error.message}`);
  process.exitCode = 1;
});
child.once("exit", (code, signal) => {
  process.exitCode = signal ? 1 : (code ?? 1);
});
