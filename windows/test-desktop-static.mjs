import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import test from "node:test";

const launcher = readFileSync(
  new URL("./Launcher.cs", import.meta.url),
  "utf8",
);

test("release tag validation rejects a tag that differs from package.json", () => {
  const packageJson = JSON.parse(
    readFileSync(new URL("../package.json", import.meta.url), "utf8"),
  );
  const result = spawnSync(
    process.execPath,
    [fileURLToPath(new URL("./validate-release-tag.mjs", import.meta.url))],
    {
      cwd: fileURLToPath(new URL("../", import.meta.url)),
      env: {
        ...process.env,
        GITHUB_REF_NAME: `v${packageJson.version}-mismatch`,
      },
      encoding: "utf8",
    },
  );

  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /does not match package version/);
});

test("release tag validation accepts the package.json version", () => {
  const packageJson = JSON.parse(
    readFileSync(new URL("../package.json", import.meta.url), "utf8"),
  );
  const tag = `v${packageJson.version}`;
  const result = spawnSync(
    process.execPath,
    [fileURLToPath(new URL("./validate-release-tag.mjs", import.meta.url))],
    {
      cwd: fileURLToPath(new URL("../", import.meta.url)),
      env: { ...process.env, GITHUB_REF_NAME: tag },
      encoding: "utf8",
    },
  );

  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout.trim(), `Validated release tag ${tag}`);
});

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
  assert.match(
    launcher,
    /Path\.Combine\(profile,\s*"webview2"\)/,
    "launcher must store WebView2 data below %LOCALAPPDATA%\\Mantis 2.0\\webview2",
  );
  assert.match(
    launcher,
    /destination\.IsLoopback/,
    "launcher must only allow loopback navigation",
  );
  assert.match(
    launcher,
    /value\.IsLoopback/,
    "launcher must only accept loopback MANTIS_READY URLs",
  );
  assert.doesNotMatch(
    launcher,
    /NotifyIcon|Process\.Start\(new ProcessStartInfo\(target/,
    "launcher must not use tray or external browser",
  );
});

test("remote debugging is opt-in, loopback-only and uses a disposable profile", () => {
  assert.match(
    launcher,
    /GetEnvironmentVariable\(["']MANTIS_TEST_WEBVIEW2["']\)/,
    "remote debugging must require the explicit test opt-in",
  );
  assert.match(
    launcher,
    /CoreWebView2EnvironmentOptions\s+options\s*=\s*null/,
    "normal WebView2 startup must pass no browser debugging options",
  );
  assert.match(
    launcher,
    /if\s*\(\s*testWebView2\s*\)[\s\S]*?CoreWebView2EnvironmentOptions/,
    "test-only browser options must be created inside the opt-in branch",
  );
  assert.match(
    launcher,
    /--remote-debugging-address=127\.0\.0\.1/,
    "the DevTools endpoint must bind to loopback only",
  );
  assert.match(
    launcher,
    /--remote-debugging-port=/,
    "the test WebView2 must expose its dynamically selected DevTools port",
  );
  assert.match(
    launcher,
    /MANTIS_TEST_WEBVIEW2_PORT/,
    "the test runner must be able to discover the DevTools port",
  );
  assert.match(
    launcher,
    /Path\.GetTempPath\(\)/,
    "test WebView2 data must use a disposable profile outside user data",
  );
});

test("WebView2 automation attaches to the installed target without launching a browser", () => {
  const runner = readFileSync(
    new URL("./test-webview2.mjs", import.meta.url),
    "utf8",
  );
  assert.match(runner, /connectOverCDP/);
  assert.match(runner, /MANTIS_TEST_WEBVIEW2_PORT/);
  assert.match(runner, /127\.0\.0\.1/);
  assert.match(runner, /\/json\/version/);
  assert.match(
    runner,
    /ECONNREFUSED/,
    "endpoint shutdown checks must fail closed on timeouts and other network errors",
  );
  assert.doesNotMatch(
    runner,
    /\.launch\s*\(/,
    "desktop automation must not start a standalone Chromium or Edge browser",
  );
  assert.match(
    runner,
    /--exit/,
    "the runner must request graceful closure of the installed launcher",
  );
});

test("launcher opens ranking popups in a restricted in-app WebView2 child", () => {
  assert.match(
    launcher,
    /HandleRankingNewWindow/,
    "launcher must handle the main WebView2 new-window request",
  );
  assert.match(
    launcher,
    /GetDeferral\(\)/,
    "launcher must defer ranking popup creation",
  );
  assert.match(
    launcher,
    /e\.NewWindow\s*=\s*ranking\.CoreWebView2/,
    "launcher must assign the child WebView2 to the popup request",
  );
  assert.match(
    launcher,
    /new RankingWindow\(environment,\s*rankingOrigin\)/,
    "RankingWindow must receive the shared environment and validated origin",
  );
  assert.match(
    launcher,
    /destination\.Scheme,\s*"https"/,
    "child navigation must require HTTPS",
  );
  assert.match(
    launcher,
    /NewWindowRequested[\s\S]*e\.Handled\s*=\s*true/,
    "child popups must remain blocked",
  );
  assert.doesNotMatch(
    launcher,
    /Process\.Start|UseShellExecute\s*=\s*true/,
    "ranking links must not launch a system browser",
  );
  assert.match(
    launcher,
    /MANTIS_RATING_ORIGIN/,
    "launcher must consume the validated origin handoff",
  );
});

test("launcher closes the server before exiting", () => {
  assert.match(launcher, /FormClosing/, "launcher must handle FormClosing");
  assert.match(
    launcher,
    /closing = true;[\s\S]*server\.StandardInput\.WriteLine\("exit"\)/,
    "launcher must enter shutdown before asking the server to exit",
  );
  assert.match(
    launcher,
    /server\.StandardInput\.WriteLine\("exit"\)/,
    "Form closing must request server exit",
  );
  assert.match(
    launcher,
    /if \(failure != null\) ShowFailure\(failure\);[\s\S]*CloseAfterServerExit\(\);/,
    "launcher must surface a failure before the final close after server exit",
  );
  assert.match(
    launcher,
    /DateTime\.UtcNow - stopRequested > TimeSpan\.FromSeconds\(15\)[\s\S]*server\.Kill\(\)/,
    "launcher must keep force-kill as a 15-second fallback",
  );
  assert.match(
    launcher,
    /void CloseAfterServerExit\(\)[\s\S]*closing = true;[\s\S]*Close\(\);/,
    "CloseAfterServerExit must own the final form close",
  );
  assert.match(
    launcher,
    /CloseAfterServerExit\(\)/,
    "launcher must close the window only after server shutdown",
  );
});

test("Windows database preparation exposes the underlying migration error", () => {
  const database = readFileSync(
    new URL("./database.mjs", import.meta.url),
    "utf8",
  );
  assert.match(
    database,
    /cause\.message/,
    "database wrapper must include the underlying module error",
  );
  assert.match(
    database,
    /encoding:\s*["']utf8["']/,
    "database wrapper must capture migration stdout/stderr",
  );
});

test("Windows launcher creates and passes a Prisma cache under LOCALAPPDATA", () => {
  const launcher = readFileSync(
    new URL("./start.mjs", import.meta.url),
    "utf8",
  );
  const database = readFileSync(
    new URL("./database.mjs", import.meta.url),
    "utf8",
  );
  assert.match(
    launcher,
    /cache[^\n]*path\.join\([^\n]*profile[^\n]*["']cache["'][^\n]*["']prisma["']/,
    "launcher must derive the Prisma cache from the user profile",
  );
  assert.match(
    launcher,
    /mkdirSync\(\w*cache\w*,\s*\{\s*recursive:\s*true\s*\}\)/,
    "launcher must create the cache directory before migration",
  );
  assert.match(
    database,
    /CACHE_DIR:\s*cache/,
    "migration process must receive CACHE_DIR",
  );
});

test("Windows payload filter preserves Effect Test modules", () => {
  const packaging = readFileSync(
    new URL("./package.mjs", import.meta.url),
    "utf8",
  );
  const precisePayloadFilter =
    /(?:^|[\\/])(?:readme(?:\.[^\\/]+)?|changelog(?:\.[^\\/]+)?|tests?|fixtures?)(?:[\\/]|$)/i;
  assert.equal(
    precisePayloadFilter.test("effect/dist/cjs/TestAnnotation.js"),
    false,
    "Effect TestAnnotation.js must not match the precise payload filter",
  );
  assert.doesNotMatch(
    packaging,
    /\(\?:\^\|\[\\\\\/\]\)\(\?:readme\|changelog\|test\)/,
    "packaging must not reuse the broad readme/changelog/test basename filter",
  );
});

test("Windows package stages WebView2 assemblies and loader beside Mantis.exe", () => {
  const packaging = readFileSync(
    new URL("./package.mjs", import.meta.url),
    "utf8",
  );
  assert.match(
    packaging,
    /path\.join\(payload,\s*"Microsoft\.Web\.WebView2\.Core\.dll"\)/,
    "Core assembly must be staged beside Mantis.exe",
  );
  assert.match(
    packaging,
    /path\.join\(payload,\s*"Microsoft\.Web\.WebView2\.WinForms\.dll"\)/,
    "WinForms assembly must be staged beside Mantis.exe",
  );
  assert.match(
    packaging,
    /path\.join\(payload,\s*"WebView2Loader\.dll"\)/,
    "native WebView2 loader must be staged beside Mantis.exe",
  );
  assert.match(
    packaging,
    /["']net462["']/,
    "SDK assembly path must use lib/net462",
  );
  assert.doesNotMatch(
    packaging,
    /["']net45["']/,
    "SDK assembly path must not use lib/net45",
  );
  assert.doesNotMatch(
    packaging,
    /copy\([\s\S]*path\.join\(payload,\s*"runtimes",\s*"win-x64",\s*"native",\s*"WebView2Loader\.dll"\)/,
    "WebView2 loader runtime copy must not be staged under runtimes/win-x64/native",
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
    /path\.join\(payload,\s*"Microsoft\.Web\.WebView2\.Core\.dll"\)/,
    "the staged payload must verify the WebView2 Core DLL path at payload root",
  );
  assert.match(
    packaging,
    /path\.join\(payload,\s*"Microsoft\.Web\.WebView2\.WinForms\.dll"\)/,
    "the staged payload must verify the WebView2 WinForms DLL path at payload root",
  );
  assert.match(
    packaging,
    /path\.join\(payload,\s*"WebView2Loader\.dll"\)/,
    "the staged payload must verify the native WebView2 loader path at payload root",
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

test("Windows package bundles the offline Evergreen x64 runtime", () => {
  const packaging = readFileSync(
    new URL("./package.mjs", import.meta.url),
    "utf8",
  );
  assert.match(
    packaging,
    /MicrosoftEdgeWebView2RuntimeInstallerX64\.exe/,
    "the payload must use Microsoft's Evergreen Standalone x64 installer",
  );
  assert.match(
    packaging,
    /runtimeResponse\.url[\s\S]*MicrosoftEdgeWebView2RuntimeInstallerX64\.exe/,
    "the final response must be verified as the x64 standalone runtime",
  );
  assert.match(
    packaging,
    /webView2StandaloneMinimumBytes\s*=\s*100\s*\*\s*1024\s*\*\s*1024/,
    "the package must reject the small network-dependent bootstrapper",
  );
});

test("Windows package retains the Prisma Windows schema engine for offline migrations", () => {
  const packaging = readFileSync(
    new URL("./package.mjs", import.meta.url),
    "utf8",
  );
  assert.match(
    packaging,
    /schema-engine-windows\.exe/,
    "the SQLite migration schema engine must be included in the payload",
  );
  assert.match(
    packaging,
    /const schemaEngine = path\.join\([\s\S]*?"tools",\s*"node_modules",\s*"@prisma",\s*"engines",\s*"schema-engine-windows\.exe"/,
    "the schema engine must remain where Prisma resolves its CLI binaries",
  );
});

test("Windows installer QA has progress markers and a bounded overall deadline", () => {
  const qa = readFileSync(
    new URL("./test-install.ps1", import.meta.url),
    "utf8",
  );
  assert.match(qa, /QA_STEP/, "installer QA must emit progress markers");
  assert.match(
    qa,
    /Write-Host\s+"QA_STEP/,
    "QA markers must not pollute PowerShell pipeline return values",
  );
  assert.match(
    qa,
    /AddMinutes\(12\)|AddSeconds\(720\)/,
    "installer QA must have a 12-minute overall deadline",
  );
});

test("Windows installer QA covers the install path, data, and clean shutdown", () => {
  const qa = readFileSync(
    new URL("./test-install.ps1", import.meta.url),
    "utf8",
  );
  assert.match(
    qa,
    /\[string\]\$InstallDir/,
    "QA must accept an optional install directory override",
  );
  assert.match(
    qa,
    /Join-Path \$env:ProgramFiles 'Mantis 2\.0'/,
    "QA must expect the default all-users Program Files directory",
  );
  assert.match(
    qa,
    /if \(\$InstallDir\)[\s\S]*?\/DIR="\s*'\s*\+\s*\$InstallDir/,
    "QA must pass an explicit directory to the installer when requested",
  );
  assert.match(
    qa,
    /CommonDesktopDirectory/,
    "QA must check the common Desktop shortcut location",
  );
  assert.match(
    qa,
    /CommonStartMenu/,
    "QA must check the common Start menu shortcut location",
  );
  assert.match(
    qa,
    /Test-Path \$database/,
    "QA must verify the per-user database exists after startup",
  );
  assert.match(
    qa,
    /installer-preserved\.txt[\s\S]*?Test-Path \$sentinel/,
    "QA must ensure installation preserves per-user files",
  );
  assert.match(
    qa,
    /\/TASKS=desktopicon,startmenuicon/,
    "QA must verify the selected common shortcuts",
  );
  assert.match(
    qa,
    /while \(\[datetime\]::UtcNow -lt \$end\) \{\s+Assert-QADeadline\s+\$launcher\.Refresh\(\)\s+\$handle = \$launcher\.MainWindowHandle\s+if \(\$handle -ne \[IntPtr\]::Zero\) \{ break \}\s+Start-Sleep -Milliseconds 100\s+\}\s+\$usedWindowHandle = \$handle -ne \[IntPtr\]::Zero\s+if \(\$handle -ne \[IntPtr\]::Zero\) \{\s+\[MantisWindow\]::SendMessage\(\$handle, 0x0010, \[IntPtr\]::Zero, \[IntPtr\]::Zero\)\s+\} else \{\s+if \(!\$AllowHandleFallback\) \{ throw 'MainWindowHandle non disponibile per la chiusura WM_CLOSE\.' \}\s+Start-Process \$exe -ArgumentList '--exit' -Wait\s+\}\s+if \(!\$launcher\.WaitForExit\(30000\)\) \{/,
    "QA must close the desktop window through the MainWindowHandle / WM_CLOSE / WaitForExit block",
  );
  assert.match(
    qa,
    /if \(\$serverProcessId\) \{\s+\$nodeEnd = \[datetime\]::UtcNow\.AddSeconds\(30\)\s+while \(\[datetime\]::UtcNow -lt \$nodeEnd\) \{\s+Assert-QADeadline\s+if \(!\(Get-Process -Id \$serverProcessId -ErrorAction SilentlyContinue\)\) \{ break \}\s+Start-Sleep -Milliseconds 200\s+\}\s+if \(Get-Process -Id \$serverProcessId -ErrorAction SilentlyContinue\) \{\s+throw 'node\.exe non si è chiuso\.'\s+\}\s+\}/,
    "QA must wait for the embedded node.exe process to terminate",
  );
  assert.match(
    qa,
    /function Assert-EndpointUnavailable\(\[string\]\$Url\) \{\s+Test-Node @\('-e', "const url=process\.argv\[1\];const timeout=setTimeout\(\(\)=>process\.exit\(2\),2000\);fetch\(url\)\.then\(\(\)=>process\.exit\(1\)\)\.catch\(\(\)=>process\.exit\(0\)\)\.finally\(\(\)=>clearTimeout\(timeout\)\);", \$Url\)\s+\}/,
    "QA must verify the loopback endpoint is unavailable using the fetch-based shutdown probe",
  );
  assert.match(
    qa,
    /Assert-EndpointUnavailable \$Url/,
    "QA must call the loopback endpoint unavailable check after shutdown",
  );
  assert.doesNotMatch(
    qa,
    /test-tournament|scenario|\/CURRENTUSER|\/TASKS=desktopicon(?!,startmenuicon)|\/TASKS=startmenuicon(?!,desktopicon)/,
    "the release smoke test must not run tournament, reinstall, or shortcut-matrix scenarios",
  );
  assert.doesNotMatch(
    qa,
    /test-database\.mjs|prepareDatabase/,
    "the release smoke test must not rerun the extended migration and backup suite",
  );
});

test("Windows VM smoke test uses a synthetic administrator account and the installed WebView2", () => {
  const guest = readFileSync(
    new URL("./qa/desktop.ps1", import.meta.url),
    "utf8",
  );
  const install = readFileSync(
    new URL("./test-install.ps1", import.meta.url),
    "utf8",
  );
  const webView2ScriptPath = new URL("./test-webview2.ps1", import.meta.url);
  const unattended = readFileSync(
    new URL("./qa/Autounattend.xml", import.meta.url),
    "utf8",
  );
  const vmHarness = readFileSync(
    new URL("./qa/desktop.py", import.meta.url),
    "utf8",
  );
  assert.match(
    guest,
    /IsInRole\(\[Security\.Principal\.WindowsBuiltInRole\]::Administrator\)/,
    "the guest must verify administrator context for an all-users install",
  );
  assert.match(
    install,
    /\$webView2Test = Join-Path \$PSScriptRoot 'test-webview2\.ps1'[\s\S]*?& \$webView2Test -Node \$node -App \$exe -Profile \$profileDir/,
    "the installed-app smoke test must run the WebView2 functional test",
  );
  assert.ok(
    readFileSync(webView2ScriptPath, "utf8").includes("test-webview2.mjs"),
    "the packaged Windows wrapper must invoke the WebView2 runner",
  );
  assert.match(
    unattended,
    /<AutoLogon>[\s\S]*?<Username>VmAdmin<\/Username>/,
    "the offline VM must log on with its synthetic administrator account",
  );
  assert.match(
    unattended,
    /ConsentPromptBehaviorAdmin[\s\S]*?\/d 0/,
    "the disposable VM must auto-approve administrator elevation for unattended installation",
  );
  assert.match(
    vmHarness,
    /Start-Process -FilePath powershell\.exe -Verb RunAs -Wait[\s\S]*?desktop\.ps1/,
    "the VM startup harness must launch the smoke test with an elevated token",
  );
  assert.equal(
    (unattended.match(/<RunSynchronous>/g) ?? []).length,
    1,
    "the unattended configuration must have one RunSynchronous section",
  );
  assert.equal(
    (unattended.match(/<\/RunSynchronous>/g) ?? []).length,
    1,
    "all unattended commands must be enclosed by one RunSynchronous section",
  );
  assert.match(
    guest,
    /Windows 11[\s\S]*?Selected Install Path/,
    "Windows 11 smoke test must exercise a custom directory containing spaces",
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

test("installer targets all users and keeps directory and progress pages available", () => {
  const setup = readFileSync(new URL("./setup.iss", import.meta.url), "utf8");
  assert.match(
    setup,
    /^PrivilegesRequired=admin$/m,
    "machine-wide installation must request administrator privileges",
  );
  assert.match(
    setup,
    /^DefaultDirName=\{autopf\}\\Mantis 2\.0$/m,
    "default install directory must use the architecture-aware Program Files path",
  );
  assert.match(
    setup,
    /^DisableDirPage=no$/m,
    "the user must be able to select the install directory",
  );
  assert.match(
    setup,
    /Name:\s*"\{commondesktop\}\\Mantis 2\.0"/,
    "optional desktop shortcut must be available to all users",
  );
  assert.match(
    setup,
    /Name:\s*"\{commonprograms\}\\Mantis 2\.0"/,
    "optional Start menu shortcut must be available to all users",
  );
  assert.match(
    setup,
    /StatusMsg:\s*"Installazione del runtime WebView2/,
    "WebView2 installation must show progress status",
  );
  assert.match(
    setup,
    /procedure CurStepChanged\(CurStep:\s*TSetupStep\);[\s\S]*?CurStep\s*=\s*ssPostInstall[\s\S]*?WizardForm\.StatusLabel\.Caption\s*:=\s*'Finalizzazione installazione/,
    "the installer must show a finalization status after file installation",
  );
});

test("Windows distribution publishes matching version tags only after Win10 and Win11 QA", () => {
  const workflow = readFileSync(
    new URL(
      "../.github/workflows/windows-distribution.yml",
      import.meta.url,
    ),
    "utf8",
  );
  const packageIndex = workflow.indexOf("\n  package:\n");
  const desktopIndex = workflow.indexOf("\n  desktop:\n");
  const publishIndex = workflow.indexOf("\n  publish:\n");
  const packageBlock = workflow.slice(packageIndex, desktopIndex);
  const desktopBlock = workflow.slice(desktopIndex, publishIndex);
  const publishBlock = workflow.slice(publishIndex);

  assert.match(
    workflow,
    /push:\s*\n\s+tags:\s*\[\s*['"]?v\*['"]?\s*\]/,
    "automatic releases must be triggered by version tags",
  );
  assert.doesNotMatch(
    workflow,
    /branches:\s*\[\s*windows-distribution\s*\]/,
    "the standalone app workflow must not depend on the old release branch",
  );
  assert.match(
    workflow,
    /workflow_dispatch:[\s\S]*?installer_run:/,
    "manual desktop QA reruns must remain available",
  );
  assert.match(
    workflow,
    /\n  package:\n/,
    "workflow must define a package job",
  );
  assert.match(
    workflow,
    /\n  desktop:\n/,
    "workflow must define a desktop job",
  );
  assert.match(
    workflow,
    /\n  publish:\n/,
    "workflow must define a publish job",
  );
  assert.match(
    packageBlock,
    /name:\s*Validate release tag[\s\S]*?if:\s*\$\{\{\s*github\.event_name\s*==\s*'push'\s*\}\}[\s\S]*?run:\s*node windows\/validate-release-tag\.mjs/,
    "tagged packages must execute the tested version check",
  );
  assert.doesNotMatch(
    workflow,
    /working-directory:\s*mantis-clone|mantis-clone\/windows|mantis-clone\/build/,
    "all workflow paths must be relative to the standalone app repository root",
  );
  assert.match(
    packageBlock,
    /path:\s*build\/windows\/Mantis-2\.0-Setup-x64\.exe/,
    "the package job must upload the installer from the app root",
  );
  assert.match(
    packageBlock,
    /name:\s*playwright-core-for-webview2[\s\S]*?path:\s*node_modules\/playwright-core/,
    "the package job must make playwright-core available to the disposable VM",
  );
  assert.match(
    workflow,
    /desktop:\n[\s\S]*?needs:\s*package/,
    "desktop QA must wait for the package job",
  );
  assert.match(
    workflow,
    /os:\s*Windows-10[\s\S]*?os:\s*Windows-11/,
    "the release gate must test both supported Windows versions",
  );
  assert.match(
    desktopBlock,
    /windows\/test-install\.ps1/,
    "desktop QA must stage the installer test from the app root",
  );
  assert.doesNotMatch(
    packageBlock,
    /test-install\.ps1|test-webview2\.mjs/i,
    "the package job must build and upload the candidate without repeating installer acceptance tests",
  );
  assert.match(
    desktopBlock,
    /playwright-core-for-webview2[\s\S]*?playwright-core/,
    "the Windows matrix must stage playwright-core without installing a browser",
  );
  assert.match(
    desktopBlock,
    /test-webview2\.mjs[\s\S]*?mock-rating-service\.mjs/,
    "the Windows matrix must stage the installed-app runner and local rating mock",
  );
  assert.doesNotMatch(
    desktopBlock,
    /chromium-headless-shell|test-tournament/i,
    "the Windows matrix must not install a standalone browser or unrelated tournament fixtures",
  );
  assert.doesNotMatch(
    desktopBlock,
    /test-database\.mjs|windows\/database\.mjs/,
    "the Windows matrix must not stage the extended migration test",
  );
  assert.doesNotMatch(
    workflow,
    /contains\(github\.event\.head_commit\.message/,
    "desktop QA must not depend on a commit-message opt-in",
  );
  assert.match(
    workflow,
    /desktop:\n[\s\S]*?if:\s*\$\{\{\s*always\(\)\s*&&\s*!cancelled\(\)\s*&&\s*\(\s*inputs\.installer_run\s*\|\|\s*needs\.package\.result\s*==\s*'success'\s*\)\s*\}\}/,
    "desktop QA must preserve the cancellation guard while still allowing explicit installer reruns",
  );
  assert.match(
    workflow,
    /name:\s*\$\{\{\s*inputs\.installer_run\s*&&\s*'Mantis-2\.0-Windows-x64'\s*\|\|\s*'candidato-per-collaudo'\s*\}\}/,
    "desktop QA must download the current candidate artifact by default",
  );
  assert.match(
    workflow,
    /run-id:\s*\$\{\{\s*inputs\.installer_run\s*\|\|\s*github\.run_id\s*\}\}/,
    "desktop QA must use the explicit rerun source or the current workflow run",
  );
  assert.doesNotMatch(
    packageBlock,
    /name:\s*Mantis-2\.0-Windows-x64/,
    "package must not publish the final release artifact before desktop QA passes",
  );
  assert.match(
    publishBlock,
    /if:\s*\$\{\{[\s\S]*?github\.event_name\s*==\s*'push'[\s\S]*?startsWith\(github\.ref,\s*'refs\/tags\/v'\)[\s\S]*?!inputs\.installer_run[\s\S]*?needs\.package\.result\s*==\s*'success'[\s\S]*?needs\.desktop\.result\s*==\s*'success'[\s\S]*?\}\}/,
    "cross-repo publication must require a version-tag push and both successful QA jobs",
  );
  assert.match(
    publishBlock,
    /sha256sum\s+Mantis-2\.0-Setup-x64\.exe\s*>\s*SHA256SUMS\.txt[\s\S]*?sha256sum\s+--check\s+SHA256SUMS\.txt/,
    "the checksum must be generated from and verified against the exact tested installer",
  );
  assert.match(
    publishBlock,
    /GH_TOKEN:\s*\$\{\{\s*secrets\.MANTIS_DOWNLOADS_TOKEN\s*\}\}/,
    "cross-repository publication must use the dedicated Actions secret",
  );
  assert.match(
    publishBlock,
    /gh release create[\s\S]*?GianmarcoRuffi\/mantis-downloads[\s\S]*?Mantis-2\.0-Setup-x64\.exe[\s\S]*?SHA256SUMS\.txt/,
    "the release must target mantis-downloads and attach the installer and checksum",
  );
  assert.match(
    publishBlock,
    /needs:\n[\s\S]*?- package\n[\s\S]*?- desktop[\s\S]*?actions\/download-artifact@v4[\s\S]*?name:\s*candidato-per-collaudo[\s\S]*?run-id:\s*\$\{\{\s*github\.run_id\s*\}\}[\s\S]*?actions\/upload-artifact@v4[\s\S]*?name:\s*Mantis-2\.0-Windows-x64/,
    "the validated installer must remain available as an explicit manual QA rerun source",
  );
});
