import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const launcher = readFileSync(
  new URL("./Launcher.cs", import.meta.url),
  "utf8",
);

test("launcher uses a WebView2 window instead of a browser or tray", () => {
  assert.match(
    launcher,
    /Microsoft\.Web\.WebView2\.WinForms/,
    "launcher must reference WebView2 WinForms",
  );
  assert.match(
    launcher,
    /CoreWebView2/,
    "launcher must create and use a CoreWebView2",
  );
  assert.doesNotMatch(
    launcher,
    /NotifyIcon|Process\.Start\(new ProcessStartInfo\(target/,
    "launcher must not use tray or external browser",
  );
});

test("launcher closes the server before exiting", () => {
  assert.match(launcher, /FormClosing/, "launcher must handle FormClosing");
  assert.match(
    launcher,
    /server\.StandardInput\.WriteLine\("exit"\)/,
    "Form closing must request server exit",
  );
  assert.match(
    launcher,
    /CloseAfterServerExit\(\)/,
    "launcher must close the window only after server shutdown",
  );
});

test("Windows package stages WebView2 assemblies and loader beside Mantis.exe", () => {
  const packaging = readFileSync(
    new URL("./package.mjs", import.meta.url),
    "utf8",
  );
  assert.match(
    packaging,
    /Microsoft\.Web\.WebView2\.Core\.dll/,
    "Core assembly must be staged",
  );
  assert.match(
    packaging,
    /Microsoft\.Web\.WebView2\.WinForms\.dll/,
    "WinForms assembly must be staged",
  );
  assert.match(
    packaging,
    /WebView2Loader\.dll/,
    "native WebView2 loader must be staged",
  );
});

test("Windows package extracts WebView2 with ZipFile, cleans build windows and rejects stale payload files", () => {
  const packaging = readFileSync(
    new URL("./package.mjs", import.meta.url),
    "utf8",
  );
  const payloadGateIndex = packaging.indexOf("assertPayloadClean(payload);");
  const isccIndex = packaging.indexOf("run(iscc, [");
  assert.ok(
    payloadGateIndex !== -1 && isccIndex !== -1 && payloadGateIndex < isccIndex,
    "payload cleanliness gate must run before the ISCC invocation",
  );
  assert.match(
    packaging,
    /System\.IO\.Compression\.ZipFile\]::ExtractToDirectory/,
    "WebView2 SDK must use explicit ZipFile extraction",
  );
  assert.match(
    packaging,
    /rmSync\(output,\s*\{\s*recursive:\s*true,\s*force:\s*true\s*\}\)/,
    "the full build/windows directory must be removed before staging",
  );
  assert.match(
    packaging,
    /path\.join\(payload,\s*"lib",\s*"net45",\s*"Microsoft\.Web\.WebView2\.Core\.dll"\)/,
    "the staged payload must verify the WebView2 Core DLL path",
  );
  assert.match(
    packaging,
    /path\.join\(payload,\s*"lib",\s*"net45",\s*"Microsoft\.Web\.WebView2\.WinForms\.dll"\)/,
    "the staged payload must verify the WebView2 WinForms DLL path",
  );
  assert.match(
    packaging,
    /path\.join\(payload,\s*"runtimes",\s*"win-x64",\s*"native",\s*"WebView2Loader\.dll"\)/,
    "the staged payload must verify the native WebView2 loader path",
  );
  assert.match(
    packaging,
    /MicrosoftEdgeWebview2Setup\.exe/,
    "the staged payload must keep the Evergreen runtime installer",
  );
  assert.match(
    packaging,
    /\.(?:map|d\.ts)|README|CHANGELOG|test|linux|debian|sqlite|sqlite3|sqlite\b/i,
    "payload gating must reject stale docs, maps, tests and non-SQLite engine names",
  );
});

test("Windows installer QA closes the desktop window and verifies both shortcuts", () => {
  const qa = readFileSync(
    new URL("./test-install.ps1", import.meta.url),
    "utf8",
  );
  assert.match(
    qa,
    /\/TASKS=desktopicon,startmenuicon/,
    "QA must install both optional shortcuts",
  );
  assert.match(
    qa,
    /WM_CLOSE|0x0010/,
    "QA must close the desktop window through the window close message",
  );
});

test("installer provides independent desktop and Start menu tasks", () => {
  const setup = readFileSync(new URL("./setup.iss", import.meta.url), "utf8");
  assert.match(setup, /Name:\s*"desktopicon";/, "desktop task must exist");
  assert.match(setup, /Name:\s*"startmenuicon";/, "Start menu task must exist");
  assert.match(
    setup,
    /Tasks:\s*desktopicon/,
    "desktop icon must be conditional",
  );
  assert.match(
    setup,
    /Tasks:\s*startmenuicon/,
    "Start menu icon must be conditional",
  );
});
