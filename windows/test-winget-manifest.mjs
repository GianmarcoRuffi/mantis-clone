import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

const manifestDir = new URL('../winget/manifests/2.0.4/', import.meta.url)
const read = name => readFileSync(new URL(name, manifestDir), 'utf8')
const version = read('GianmarcoRuffi.Mantis.yaml')
const installer = read('GianmarcoRuffi.Mantis.installer.yaml')
const locale = read('GianmarcoRuffi.Mantis.locale.it-IT.yaml')

test('WinGet manifests identify the same Mantis 2.0.4 package', () => {
  for (const manifest of [version, installer, locale]) {
    assert.match(manifest, /^PackageIdentifier:\s*GianmarcoRuffi\.Mantis$/m)
    assert.match(manifest, /^PackageVersion:\s*2\.0\.4$/m)
  }
  assert.match(version, /^DefaultLocale:\s*it-IT$/m)
  assert.match(version, /^ManifestType:\s*version$/m)
  assert.match(installer, /^ManifestType:\s*installer$/m)
  assert.match(locale, /^PackageLocale:\s*it-IT$/m)
  assert.match(locale, /^ManifestType:\s*defaultLocale$/m)
})

test('WinGet pins the public x64 installer and requires the interactive machine install', () => {
  assert.match(installer, /^\s+- Architecture:\s*x64$/m)
  assert.match(installer, /^InstallerType:\s*inno$/m)
  assert.match(installer, /^Scope:\s*machine$/m)
  assert.match(installer, /^ElevationRequirement:\s*elevatesSelf$/m)
  assert.match(
    installer,
    /^InstallModes:\s*\n\s+- interactive\n\s+- silent\n\s+- silentWithProgress$/m,
  )
  assert.match(
    installer,
    /^InstallerSwitches:\s*\n\s+Silent: \/VERYSILENT \/SUPPRESSMSGBOXES \/NORESTART$/m,
  )
  assert.match(
    installer,
    /^\s+SilentWithProgress: \/SILENT \/SUPPRESSMSGBOXES \/NORESTART$/m,
  )
  assert.match(installer, /^\s+- DisplayName:\s*Mantis 2\.0$/m)
  assert.match(installer, /^\s+DisplayVersion:\s*2\.0\.4$/m)
  assert.match(
    installer,
    /^\s+InstallerUrl:\s*https:\/\/github\.com\/GianmarcoRuffi\/mantis-downloads\/releases\/download\/v2\.0\.4\/Mantis-2\.0-Setup-x64\.exe$/m,
  )
  assert.match(
    installer,
    /^\s+InstallerSha256:\s*b2e35bdfd92b5b7b82aad4c6d1ee4b66d203b6a3ce5539d97759100a48e75310$/im,
  )
})
