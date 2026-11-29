import { readFileSync, existsSync, mkdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { prepareDatabase } from './database.mjs'
import { parseRatingOrigin } from './rating-url.mjs'

const root = path.dirname(fileURLToPath(import.meta.url))
const app = path.join(root, 'app')
const profile = path.join(process.env.LOCALAPPDATA, 'Mantis 2.0')
const cache = path.join(profile, 'cache', 'prisma')
const require = createRequire(path.join(app, 'server.js'))
let ready = false
let stopping = false
// The launcher owns stdin. Its exit (including a crash) closes the pipe.
function stop() {
  if (!stopping) console.log('Chiusura del server richiesta.')
  stopping = true
  if (ready) process.emit('SIGTERM')
}
process.stdin.resume()
process.stdin.on('end', stop)
process.stdin.on('data', stop)

async function start() {
  process.chdir(app)
  process.env.NODE_ENV = 'production'
  process.env.NEXT_TELEMETRY_DISABLED = '1'
  mkdirSync(profile, { recursive: true })
  mkdirSync(cache, { recursive: true })
  process.env.MANTIS_CONFIG_DIR = profile
  const config = path.join(profile, 'classifica.json')
  delete process.env.RATING_SERVICE_URL
  delete process.env.RATING_TOKEN
  if (existsSync(config)) {
    let settings
    try { settings = JSON.parse(readFileSync(config, 'utf8').replace(/^\uFEFF/, '')) }
    catch { throw new Error('Formato JSON non valido in ' + config) }
    for (const key of ['RATING_SERVICE_URL', 'RATING_TOKEN']) {
      if (typeof settings?.[key] === 'string') process.env[key] = settings[key]
    }
  }
  try {
    const ratingUrl =
      process.env.RATING_SERVICE_URL ||
      'https://mantis-classifica.mantis-circuito.workers.dev'
    console.log('MANTIS_RATING_ORIGIN ' + parseRatingOrigin(ratingUrl))
  } catch (error) {
    console.error('MANTIS_RATING_URL_INVALID ' + error.message)
  }
  process.env.DATABASE_URL = await prepareDatabase({
    database: path.join(profile, 'data', 'mantis.db'),
    backups: path.join(profile, 'backup'),
    schema: path.join(root, 'prisma', 'schema.prisma'),
    cli: path.join(root, 'tools', 'node_modules', 'prisma', 'build', 'index.js'),
    cache,
  })
  if (stopping) return process.exit(0)
  // Use the packaged Next configuration just as its standalone server.js does.
  // Port zero lets Windows allocate and bind the listening port atomically.
  const { config: nextConfig } = require('./.next/required-server-files.json')
  process.env.__NEXT_PRIVATE_STANDALONE_CONFIG = JSON.stringify(nextConfig)
  require('next')
  const { startServer } = require('next/dist/server/lib/start-server')
  await startServer({ dir: app, isDev: false, config: nextConfig, hostname: '127.0.0.1', port: 0, allowRetry: false })
  ready = true
  if (stopping) return stop()
  const url = 'http://127.0.0.1:' + process.env.PORT
  const response = await fetch(url, { signal: AbortSignal.timeout(30000) })
  if (!response.ok) throw new Error('Dashboard non disponibile (' + response.status + ').')
  await response.arrayBuffer()
  console.log('MANTIS_READY ' + url)
}

start().catch(error => {
  console.error('MANTIS_ERROR ' + error.message)
  process.exit(1)
})
