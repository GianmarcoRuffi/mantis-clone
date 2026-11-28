import { createReadStream } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { requireStaff } from '@/lib/access'
import { createVerifiedSqliteBackup } from '@/lib/sqlite-export'

export const runtime = 'nodejs'

function removeTemporaryDirectory(directory: string) {
  void rm(directory, { recursive: true, force: true }).catch(error => {
    console.error('Rimozione del backup temporaneo non riuscita.', error)
  })
}

export async function GET() {
  await requireStaff()

  const databaseUrl = process.env.DATABASE_URL ?? ''
  if (!databaseUrl.startsWith('file:')) {
    return Response.json(
      { error: 'Il backup del database è disponibile solo per SQLite locale.' },
      { status: 400 },
    )
  }

  const temporaryDirectory = await mkdtemp(path.join(tmpdir(), 'mantis-backup-'))
  const targetPath = path.join(temporaryDirectory, 'database.db')
  try {
    await createVerifiedSqliteBackup(databaseUrl, targetPath)
  } catch (error) {
    await rm(temporaryDirectory, { recursive: true, force: true })
    throw error
  }

  const timestamp = new Date().toISOString().replace(/[:.]/g, '-')
  const filename = `mantis-backup-${timestamp}.db`
  const stream = createReadStream(targetPath)
  stream.once('close', () => removeTemporaryDirectory(temporaryDirectory))
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      stream.on('data', chunk => {
        controller.enqueue(typeof chunk === 'string' ? Buffer.from(chunk) : chunk)
      })
      stream.once('end', () => controller.close())
      stream.once('error', error => controller.error(error))
    },
    cancel() {
      stream.destroy()
    },
  })

  return new Response(body, {
    headers: {
      'Content-Type': 'application/vnd.sqlite3',
      'Content-Disposition': `attachment; filename="${filename}"`,
    },
  })
}
