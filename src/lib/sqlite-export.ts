import { rm } from 'node:fs/promises'
import path from 'node:path'
import { backup, DatabaseSync } from 'node:sqlite'

function resolveSqlitePath(databaseUrl: string) {
  if (!databaseUrl.startsWith('file:')) {
    throw new Error('Il backup è disponibile solo per database SQLite.')
  }

  const rawPath = databaseUrl.slice('file:'.length).split(/[?#]/, 1)[0]
  if (!rawPath) throw new Error('DATABASE_URL non contiene il percorso del database SQLite.')

  const databasePath = decodeURIComponent(rawPath)
  return path.isAbsolute(databasePath)
    ? databasePath
    : path.resolve(process.cwd(), 'prisma', databasePath)
}

export async function createVerifiedSqliteBackup(
  databaseUrl: string,
  targetPath: string,
): Promise<void> {
  const sourcePath = resolveSqlitePath(databaseUrl)
  if (path.resolve(sourcePath) === path.resolve(targetPath)) {
    throw new Error('Il file di backup non può coincidere con il database sorgente.')
  }

  const source = new DatabaseSync(sourcePath, { readOnly: true })
  let verified = false
  try {
    await backup(source, targetPath)
    const snapshot = new DatabaseSync(targetPath, { readOnly: true })
    try {
      const integrity = snapshot.prepare('PRAGMA integrity_check').get()
      if (integrity?.integrity_check !== 'ok') {
        throw new Error('Il backup SQLite non ha superato il controllo di integrità.')
      }
      if (snapshot.prepare('PRAGMA foreign_key_check').all().length > 0) {
        throw new Error('Il backup SQLite contiene violazioni delle chiavi esterne.')
      }
      verified = true
    } finally {
      snapshot.close()
    }
  } finally {
    source.close()
    if (!verified) await rm(targetPath, { force: true })
  }
}
