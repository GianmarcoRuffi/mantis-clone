import { existsSync } from 'node:fs'
import path from 'node:path'

import { exportLegacyCatalog } from './legacy-catalog-export'
import { resolveDefaultMdbPath } from './mantis-player-import'

async function main() {
  const outputPath = process.argv[2]
  if (!outputPath) {
    throw new Error('Uso: npm run catalog:export:mantis -- <percorso-output>')
  }

  const sourcePath = resolveDefaultMdbPath()
  if (!existsSync(sourcePath)) {
    throw new Error(`MDB non trovato: ${sourcePath}. Imposta MANTIS_MDB_PATH.`)
  }

  const resolvedOutputPath = path.resolve(outputPath)
  await exportLegacyCatalog(sourcePath, resolvedOutputPath)
  console.log(`Catalogo Mantis esportato in ${resolvedOutputPath}`)
}

main().catch(error => {
  console.error(error)
  process.exitCode = 1
})
