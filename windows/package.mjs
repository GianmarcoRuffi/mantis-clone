import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const output = path.join(root, "build", "windows");
const payload = path.join(output, "payload");
const modules = path.join(root, "node_modules");
const nodeVersion = "22.23.4";
const nodeHash =
  "dccc52de28d8df2ee22d2062424f8c563070d95d8ad70c54c4bf01d590dec14f";
const webView2SdkVersion = "1.0.2592.51";
const webView2SdkArchive = path.join(
  output,
  "Microsoft.Web.WebView2." + webView2SdkVersion + ".nupkg",
);
const webView2SdkDir = path.join(output, "webview2-sdk");
const webView2RuntimeUrl =
  "https://msedge.sf.dl.delivery.mp.microsoft.com/filestreamingservice/files/58f85fae-b5f5-4443-9b8d-6d4cf627d6f6/MicrosoftEdgeWebView2RuntimeInstallerX64.exe";
const webView2StandaloneMinimumBytes = 100 * 1024 * 1024;
const env = {
  ...process.env,
  MANTIS_STANDALONE: "1",
  DATABASE_URL: "file:./build-only.db",
  NEXT_TELEMETRY_DISABLED: "1",
};

function run(file, args) {
  execFileSync(file, args, {
    cwd: root,
    env,
    stdio: "inherit",
    windowsHide: true,
  });
}
function copy(from, to) {
  cpSync(from, to, {
    recursive: true,
    dereference: true,
    filter(file) {
      const basename = path.basename(file);
      const lowerPath = file.toLowerCase();
      if (
        /^(?:\.env(?:\..*)?|\.dev\.vars.*|.*\.(?:db(?:-.*)?|sqlite3?|mdb|pem))$/i.test(
          basename,
        )
      ) {
        throw new Error("File privato nella distribuzione: " + basename);
      }
      if (
        /(?:^|[\\/])(?:readme(?:\.[^\\/]+)?|changelog(?:\.[^\\/]+)?|tests?|fixtures?)(?:[\\/]|$)/i.test(
          lowerPath,
        ) ||
        /\.(?:map|d\.ts)$/i.test(basename) ||
        (/(?:query-engine|libquery_engine|schema-engine|introspection-engine)/i.test(
          lowerPath,
        ) &&
          !/sqlite/i.test(lowerPath) &&
          !/schema-engine-windows\.exe$/i.test(lowerPath)) ||
        (/(?:linux|debian)/i.test(lowerPath) &&
          /(?:query-engine|libquery_engine|schema-engine|introspection-engine)/i.test(
            lowerPath,
          ))
      ) {
        return false;
      }
      return true;
    },
  });
}

function assertPayloadClean(rootDir) {
  for (const entry of readdirSync(rootDir, { withFileTypes: true })) {
    const fullPath = path.join(rootDir, entry.name);
    if (entry.isDirectory()) {
      assertPayloadClean(fullPath);
      continue;
    }
    const lowerPath = fullPath.toLowerCase();
    const basename = entry.name;
    if (
      /\.(?:map|d\.ts)$/i.test(basename) ||
      /(?:^|[\\/])(?:readme(?:\.[^\\/]+)?|changelog(?:\.[^\\/]+)?|tests?|fixtures?)(?:[\\/]|$)/i.test(
        lowerPath,
      ) ||
      (/(?:linux|debian)/i.test(lowerPath) &&
        /(?:query-engine|libquery_engine|schema-engine|introspection-engine)/i.test(
          lowerPath,
        )) ||
      (/(?:query-engine|libquery_engine|schema-engine|introspection-engine)/i.test(
        lowerPath,
      ) &&
        !/sqlite/i.test(lowerPath) &&
        !/schema-engine-windows\.exe$/i.test(lowerPath))
    ) {
      throw new Error(
        "Payload contains stale or unsupported file: " + fullPath,
      );
    }
  }
}

// The migration CLI has separate runtime dependencies from the traced web server.
function copyPrismaTool(name, copied = new Set()) {
  if (copied.has(name)) return;
  copied.add(name);
  const source = path.join(modules, name);
  copy(source, path.join(payload, "tools", "node_modules", name));
  const manifest = JSON.parse(
    readFileSync(path.join(source, "package.json"), "utf8"),
  );
  for (const dep of Object.keys(manifest.dependencies ?? {}))
    copyPrismaTool(dep, copied);
}

async function prepareWebView2() {
  const runtime = path.join(payload, "MicrosoftEdgeWebview2Setup.exe");
  rmSync(webView2SdkDir, { recursive: true, force: true });
  mkdirSync(webView2SdkDir, { recursive: true });
  const sdkResponse = await fetch(
    "https://www.nuget.org/api/v2/package/Microsoft.Web.WebView2/" +
      webView2SdkVersion,
  );
  if (!sdkResponse.ok)
    throw new Error("Download SDK WebView2 fallito: " + sdkResponse.status);
  writeFileSync(
    webView2SdkArchive,
    Buffer.from(await sdkResponse.arrayBuffer()),
  );
  run("powershell.exe", [
    "-NoProfile",
    "-NonInteractive",
    "-Command",
    `$ErrorActionPreference = 'Stop'; Add-Type -AssemblyName System.IO.Compression.FileSystem; [System.IO.Compression.ZipFile]::ExtractToDirectory('${webView2SdkArchive}', '${webView2SdkDir}')`,
  ]);
  for (const file of [
    path.join(
      webView2SdkDir,
      "lib",
      "net462",
      "Microsoft.Web.WebView2.Core.dll",
    ),
    path.join(
      webView2SdkDir,
      "lib",
      "net462",
      "Microsoft.Web.WebView2.WinForms.dll",
    ),
    path.join(
      webView2SdkDir,
      "runtimes",
      "win-x64",
      "native",
      "WebView2Loader.dll",
    ),
  ]) {
    if (!existsSync(file)) throw new Error("WebView2 file assente: " + file);
  }
  const runtimeResponse = await fetch(webView2RuntimeUrl);
  if (!runtimeResponse.ok)
    throw new Error(
      "Download runtime WebView2 fallito: " + runtimeResponse.status,
    );
  const runtimeResponseUrl = new URL(runtimeResponse.url);
  const runtimeBytes = Buffer.from(await runtimeResponse.arrayBuffer());
  if (
    !runtimeResponseUrl.pathname.endsWith(
      "/MicrosoftEdgeWebView2RuntimeInstallerX64.exe",
    ) ||
    runtimeBytes.length < webView2StandaloneMinimumBytes
  ) {
    throw new Error("Il download WebView2 non è lo standalone x64 offline.");
  }
  writeFileSync(runtime, runtimeBytes);
  if (!existsSync(runtime))
    throw new Error("WebView2 runtime assente: " + runtime);

  copy(
    path.join(
      webView2SdkDir,
      "lib",
      "net462",
      "Microsoft.Web.WebView2.Core.dll",
    ),
    path.join(payload, "Microsoft.Web.WebView2.Core.dll"),
  );
  copy(
    path.join(
      webView2SdkDir,
      "lib",
      "net462",
      "Microsoft.Web.WebView2.WinForms.dll",
    ),
    path.join(payload, "Microsoft.Web.WebView2.WinForms.dll"),
  );
  copy(
    path.join(
      webView2SdkDir,
      "runtimes",
      "win-x64",
      "native",
      "WebView2Loader.dll",
    ),
    path.join(payload, "WebView2Loader.dll"),
  );
}

export function stage() {
  rmSync(payload, { recursive: true, force: true });
  mkdirSync(payload, { recursive: true });
  const app = path.join(payload, "app");
  copy(path.join(root, ".next", "standalone"), app);
  for (const dir of [
    ".next/static",
    "public",
    "assets/fonts",
    "node_modules/pdfkit/js/data",
    "node_modules/pdfkit/js/standard-fonts",
    "node_modules/.prisma/client",
  ]) {
    copy(path.join(root, dir), path.join(app, dir));
  }
  for (const entry of ["schema.prisma", "migrations"])
    copy(path.join(root, "prisma", entry), path.join(payload, "prisma", entry));
  for (const name of ["database.mjs", "rating-url.mjs", "start.mjs"])
    copy(path.join(root, "windows", name), path.join(payload, name));
  copyPrismaTool("prisma");
  const schemaEngine = path.join(
    payload,
    "tools",
    "node_modules",
    "@prisma",
    "engines",
    "schema-engine-windows.exe",
  );
  if (!existsSync(schemaEngine))
    throw new Error("Prisma schema-engine Windows assente: " + schemaEngine);
}

async function build() {
  if (
    process.platform !== "win32" ||
    process.arch !== "x64" ||
    process.versions.node !== nodeVersion
  ) {
    throw new Error("Richiesti Windows x64 e Node " + nodeVersion);
  }
  if (
    readdirSync(root).some(
      (n) => /^\.env(?:\.|$)/.test(n) && n !== ".env.example",
    ) ||
    env.RATING_TOKEN ||
    env.RATING_SERVICE_URL
  ) {
    throw new Error(
      "Compilare in un checkout pulito senza configurazioni private.",
    );
  }
  rmSync(output, { recursive: true, force: true });
  mkdirSync(output, { recursive: true });
  const setup = path.join(output, "Mantis-2.0-Setup-x64.exe");
  run(process.execPath, [
    path.join(modules, "prisma/build/index.js"),
    "generate",
  ]);
  run(process.execPath, [path.join(modules, "next/dist/bin/next"), "build"]);
  stage();
  await prepareWebView2();
  const node = readFileSync(process.execPath);
  if (createHash("sha256").update(node).digest("hex") !== nodeHash)
    throw new Error(
      "node.exe non corrisponde alla versione ufficiale prevista.",
    );
  writeFileSync(path.join(payload, "node.exe"), node);
  copy(
    path.join(path.dirname(process.execPath), "LICENSE"),
    path.join(payload, "LICENSE-node.txt"),
  );
  const csc = path.join(
    process.env.WINDIR,
    "Microsoft.NET",
    "Framework64",
    "v4.0.30319",
    "csc.exe",
  );
  const sdkLib = path.join(webView2SdkDir, "lib", "net462");
  run(csc, [
    "/nologo",
    "/target:winexe",
    "/platform:x64",
    "/codepage:65001",
    "/win32icon:" + path.join(root, "public", "mantis.ico"),
    "/reference:System.Windows.Forms.dll",
    "/reference:System.Drawing.dll",
    "/reference:" + path.join(sdkLib, "Microsoft.Web.WebView2.Core.dll"),
    "/reference:" + path.join(sdkLib, "Microsoft.Web.WebView2.WinForms.dll"),
    "/out:" + path.join(payload, "Mantis.exe"),
    path.join(root, "windows", "Launcher.cs"),
  ]);
  const iscc =
    process.env.ISCC ||
    path.join(process.env["ProgramFiles(x86)"], "Inno Setup 6", "ISCC.exe");
  const version = JSON.parse(
    readFileSync(path.join(root, "package.json"), "utf8"),
  ).version;
  assertPayloadClean(payload);
  run(iscc, [
    "/Qp",
    "/DAppVersion=" + version,
    path.join(root, "windows", "setup.iss"),
  ]);
  if (!existsSync(setup))
    throw new Error("Installer assente dopo la compilazione.");
  console.log("Installer: " + setup);
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
)
  await build();
