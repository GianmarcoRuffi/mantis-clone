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

test("Windows VM smoke test uses the synthetic administrator account without browser fixtures", () => {
  const guest = readFileSync(
    new URL("./qa/desktop.ps1", import.meta.url),
    "utf8",
  );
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
  assert.doesNotMatch(
    guest,
    /MANTIS_TEST_BROWSER|Browser desktop|Browser assente/,
    "the installer smoke test must not require browser fixtures",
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

test("Windows distribution workflow runs desktop QA after package and promotes the tested installer only afterward", () => {
  const workflow = readFileSync(
    new URL(
      "../../.github/workflows/windows-distribution.yml",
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
    workflow,
    /desktop:\n[\s\S]*?needs:\s*package/,
    "desktop QA must wait for the package job",
  );
  assert.match(
    workflow,
    /os:\s*Windows-10[\s\S]*?os:\s*Windows-11/,
    "the release gate must test both supported Windows versions",
  );
  assert.doesNotMatch(
    packageBlock,
    /playwright|test-install\.ps1/i,
    "the package job must build and upload the candidate without repeating installer acceptance tests",
  );
  assert.doesNotMatch(
    desktopBlock,
    /playwright|chromium-headless-shell|test-tournament/i,
    "the Windows matrix must not install browser fixtures or run tournament acceptance tests",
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
    /if:\s*\$\{\{\s*!cancelled\(\)\s*&&\s*!inputs\.installer_run\s*&&\s*needs\.package\.result\s*==\s*'success'\s*&&\s*needs\.desktop\.result\s*==\s*'success'\s*\}\}/,
    "publish must require package and desktop success while staying excluded from explicit installer reruns",
  );
  assert.match(
    publishBlock,
    /needs:\n[\s\S]*?- package\n[\s\S]*?- desktop[\s\S]*?actions\/download-artifact@v4[\s\S]*?name:\s*candidato-per-collaudo[\s\S]*?run-id:\s*\$\{\{\s*github\.run_id\s*\}\}[\s\S]*?actions\/upload-artifact@v4[\s\S]*?name:\s*Mantis-2\.0-Windows-x64/,
    "the final release artifact must be promoted only after package and desktop QA succeed",
  );
});
