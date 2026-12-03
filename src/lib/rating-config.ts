import { randomUUID } from 'node:crypto'
import { homedir } from 'node:os'
import path from 'node:path'
import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises'

const TOKEN_MAX_LENGTH = 512
const DEFAULT_RATING_SERVICE_URL = 'https://mantis-classifica.mantis-circuito.workers.dev'

type RatingSettings = Record<string, unknown>

export function getRatingServiceUrl() {
  return process.env.RATING_SERVICE_URL || DEFAULT_RATING_SERVICE_URL
}

function isRecord(value: unknown): value is RatingSettings {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function getConfigPath() {
  const configuredDirectory = process.env.MANTIS_CONFIG_DIR?.trim()
  if (configuredDirectory) {
    return path.resolve(configuredDirectory, 'classifica.json')
  }

  if (process.platform === 'win32') {
    const localAppData = process.env.LOCALAPPDATA?.trim()
    if (!localAppData) throw new Error('LOCALAPPDATA non è configurata.')
    return path.join(localAppData, 'Mantis 2.0', 'classifica.json')
  }

  const configHome = process.env.XDG_CONFIG_HOME?.trim() || path.join(homedir(), '.config')
  return path.join(configHome, 'mantis', '2.0', 'classifica.json')
}

function errorCode(error: unknown) {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    return typeof error.code === 'string' ? error.code : undefined
  }
  return undefined
}

async function readSettings(configPath: string): Promise<RatingSettings> {
  let contents: string
  try {
    contents = await readFile(configPath, 'utf8')
  } catch (error) {
    if (errorCode(error) === 'ENOENT') return {}
    throw error
  }

  let parsed: unknown
  try {
    parsed = JSON.parse(contents)
  } catch {
    throw new Error('Il file di configurazione della classifica non contiene JSON valido.')
  }
  if (!isRecord(parsed)) {
    throw new Error('Il file di configurazione della classifica deve contenere un oggetto JSON.')
  }
  return parsed
}

export async function getRatingToken(): Promise<string | null> {
  if (process.env.VERCEL) {
    return process.env.RATING_TOKEN?.trim() || null
  }

  const settings = await readSettings(getConfigPath())
  const configuredToken = settings.RATING_TOKEN
  if (typeof configuredToken === 'string' && configuredToken.trim()) {
    return configuredToken.trim()
  }
  return process.env.RATING_TOKEN?.trim() || null
}

async function removeTemporaryFile(filePath: string) {
  try {
    await unlink(filePath)
  } catch (error) {
    if (errorCode(error) !== 'ENOENT') throw error
  }
}

export async function saveRatingToken(token: string): Promise<void> {
  if (process.env.VERCEL) {
    throw new Error('Il token della classifica deve essere configurato dall’amministratore del server.')
  }

  const normalizedToken = token.trim()
  if (!normalizedToken) throw new Error('Inserire un token valido.')
  if (normalizedToken.length > TOKEN_MAX_LENGTH) {
    throw new Error('Il token supera la lunghezza massima consentita.')
  }

  const configPath = getConfigPath()
  const directory = path.dirname(configPath)
  await mkdir(directory, { recursive: true, mode: 0o700 })
  const settings = await readSettings(configPath)
  const updatedSettings = { ...settings, RATING_TOKEN: normalizedToken }
  const temporaryPath = path.join(directory, `.classifica.json.${randomUUID()}.tmp`)
  let temporaryCreated = false

  try {
    await writeFile(temporaryPath, `${JSON.stringify(updatedSettings, null, 2)}\n`, {
      encoding: 'utf8',
      flag: 'wx',
      mode: 0o600,
    })
    temporaryCreated = true
    await rename(temporaryPath, configPath)
    temporaryCreated = false
  } finally {
    if (temporaryCreated) await removeTemporaryFile(temporaryPath)
  }
}
