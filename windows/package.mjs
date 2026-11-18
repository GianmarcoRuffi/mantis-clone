import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const output = path.join(root, 'build', 'windows')
const payload = path.join(output, 'payload')
const modules = path.join(root, 'node_modules')
const nodeVersion = '22.23.4'
const nodeHash = 'dccc52de28d8df2ee22d2062424f8c563070d95d8ad70c54c4bf01d590dec14f'
const env = { ...process.env, MANTIS_STANDALONE: '1', DATABASE_URL: 'file:./build-only.db', NEXT_TELEMETRY_DISABLED: '1' }

function run(file, args) {
  execFileSync(file, args, { cwd: root, env, stdio: 'inherit', windowsHide: true })
}
function copy(from, to) {
  cpSync(from, to, { recursive: true, dereference: true, filter(file) {
    if (/^(?:\.env(?:\..*)?|\.dev\.vars.*|.*\.(?:db(?:-.*)?|sqlite3?|mdb|pem))$/i.test(path.basename(file))) {
      throw new Error('File privato nella distribuzione: ' + path.basename(file))
    }
    return true
  } })
}

// The migration CLI has separate runtime dependencies from the traced web server.
function copyPrismaTool(name, copied = new Set()) {
  if (copied.has(name)) return
  copied.add(name)
  const source = path.join(modules, name)
  copy(source, path.join(payload, 'tools', 'node_modules', name))
  const manifest = JSON.parse(readFileSync(path.join(source, 'package.json'), 'utf8'))
  for (const dep of Object.keys(manifest.dependencies ?? {})) copyPrismaTool(dep, copied)
}

export function stage() {
  rmSync(payload, { recursive: true, force: true })
  mkdirSync(payload, { recursive: true })
  const app = path.join(payload, 'app')
  copy(path.join(root, '.next', 'standalone'), app)
  for (const dir of ['.next/static', 'public', 'assets/fonts', 'node_modules/pdfkit/js/data', 'node_modules/pdfkit/js/standard-fonts', 'node_modules/.prisma/client']) {
    copy(path.join(root, dir), path.join(app, dir))
  }
  for (const entry of ['schema.prisma', 'migrations']) copy(path.join(root, 'prisma', entry), path.join(payload, 'prisma', entry))
  for (const name of ['database.mjs', 'start.mjs']) copy(path.join(root, 'windows', name), path.join(payload, name))
  copyPrismaTool('prisma')
}

async function build() {
  if (process.platform !== 'win32' || process.arch !== 'x64' || process.versions.node !== nodeVersion) {
    throw new Error('Richiesti Windows x64 e Node ' + nodeVersion)
  }
  if (readdirSync(root).some(n => /^\.env(?:\.|$)/.test(n) && n !== '.env.example') || env.RATING_TOKEN || env.RATING_SERVICE_URL) {
    throw new Error('Compilare in un checkout pulito senza configurazioni private.')
  }
  const setup = path.join(output, 'Mantis-2.0-Setup-x64.exe')
  rmSync(setup, { force: true })
  run(process.execPath, [path.join(modules, 'prisma/build/index.js'), 'generate'])
  run(process.execPath, [path.join(modules, 'next/dist/bin/next'), 'build'])
  stage()
  const node = readFileSync(process.execPath)
  if (createHash('sha256').update(node).digest('hex') !== nodeHash) throw new Error('node.exe non corrisponde alla versione ufficiale prevista.')
  writeFileSync(path.join(payload, 'node.exe'), node)
  copy(path.join(path.dirname(process.execPath), 'LICENSE'), path.join(payload, 'LICENSE-node.txt'))
  const csc = path.join(process.env.WINDIR, 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe')
  run(csc, ['/nologo', '/target:winexe', '/platform:x64', '/codepage:65001', '/win32icon:' + path.join(root, 'public', 'mantis.ico'),
    '/reference:System.Windows.Forms.dll', '/reference:System.Drawing.dll', '/out:' + path.join(payload, 'Mantis.exe'), path.join(root, 'windows', 'Launcher.cs')])
  const iscc = process.env.ISCC || path.join(process.env['ProgramFiles(x86)'], 'Inno Setup 6', 'ISCC.exe')
  const version = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8')).version
  run(iscc, ['/Qp', '/DAppVersion=' + version, path.join(root, 'windows', 'setup.iss')])
  if (!existsSync(setup)) throw new Error('Installer assente dopo la compilazione.')
  console.log('Installer: ' + setup)
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await build()
