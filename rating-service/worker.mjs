import { tiers, transfer } from '../src/lib/rating.ts'
import { isCircuitUdeId, TEMPORARY_UDE_CONFLICT } from '../src/lib/ude-id.ts'

import { page } from './page.mjs'

const legacyCircuitId = /^C-[a-f0-9-]{36}$/

const publicPlayers = `SELECT key, id, replace(name, ' - ', ' ') AS name, rating, wins
FROM players WHERE EXISTS (SELECT 1 FROM entries WHERE entries.key=players.key)`
const rankedPlayers = `SELECT row_number() OVER (
  ORDER BY rating DESC, wins DESC, name COLLATE NOCASE, id, key
) AS position, id, name, rating
FROM (${publicPlayers})`
const matchesSearch = 'instr(lower(name),lower(?)) OR instr(lower(id),lower(?))'

export default {
  async fetch(req, env) {
    const path = new URL(req.url).pathname
    if (req.method === 'GET' && path === '/')
      return new Response(page, {
        headers: { 'content-type': 'text/html; charset=utf-8' },
      })
    if (req.method === 'POST' && path === '/tournaments') {
      const owner = Object.entries(JSON.parse(env.ORGANIZERS || '{}')).find(
        ([, token]) =>
          token && req.headers.get('Authorization') === 'Bearer ' + token,
      )?.[0]
      if (!owner) return new Response(null, { status: 401 })
      const headers = new Headers(req.headers)
      headers.set('x-owner', owner)
      req = new Request(req, { headers })
    } else if (req.method !== 'GET' || !['/ratings', '/ratings/export'].includes(path))
      return new Response(null, { status: 404 })
    return env.LEAGUE.get(env.LEAGUE.idFromName('yugioh')).fetch(req)
  },
}

export class League {
  constructor(ctx) {
    this.storage = ctx.storage
    this.sql = ctx.storage.sql
    this.sql.exec(
      'CREATE TABLE IF NOT EXISTS events(id TEXT PRIMARY KEY,owner TEXT,revision INTEGER,body TEXT, date TEXT); CREATE TABLE IF NOT EXISTS players(key TEXT PRIMARY KEY,id TEXT,name TEXT,rating INTEGER); CREATE TABLE IF NOT EXISTS entries(event TEXT,key TEXT,delta INTEGER DEFAULT 0,PRIMARY KEY(event,key)); CREATE INDEX IF NOT EXISTS entries_player ON entries(key); CREATE INDEX IF NOT EXISTS events_date ON events(date,id); CREATE TABLE IF NOT EXISTS revisions(event TEXT,revision INTEGER,body TEXT,PRIMARY KEY(event,revision)); CREATE TABLE IF NOT EXISTS aliases(alias TEXT PRIMARY KEY,key TEXT);',
    )
    this.sql.exec('CREATE INDEX IF NOT EXISTS players_public_id ON players(id)')
    if (!this.sql.exec('PRAGMA table_info(entries)').toArray().some(column => column.name === 'wins')) {
      this.storage.transactionSync(() => {
        this.sql.exec('ALTER TABLE entries ADD COLUMN wins INTEGER NOT NULL DEFAULT 0')
        this.sql.exec('ALTER TABLE players ADD COLUMN wins INTEGER NOT NULL DEFAULT 0')
        this.sql.exec(`
          UPDATE entries SET wins = tally.wins FROM (
            SELECT events.id AS event, aliases.key, count(*) AS wins
            FROM events, json_each(events.body, '$.matches') AS match
            JOIN aliases ON aliases.alias = events.owner || '/' ||
              json_extract(match.value, CASE json_extract(match.value, '$[2]')
                WHEN 1 THEN '$[0]' WHEN 0 THEN '$[1]' END)
            GROUP BY events.id, aliases.key
          ) AS tally WHERE entries.event = tally.event AND entries.key = tally.key
        `)
        this.sql.exec('UPDATE players SET wins=COALESCE((SELECT sum(wins) FROM entries WHERE entries.key=players.key),0)')
      })
    }
    const legacyPlayers = this.sql
      .exec("SELECT key, id FROM players WHERE id GLOB 'C-*'")
      .toArray()
      .filter(({ id }) => legacyCircuitId.test(id))
    if (legacyPlayers.length) {
      this.storage.transactionSync(() => {
        for (const { key } of legacyPlayers) {
          const id = this.allocateCircuitId(key)
          this.sql.exec('UPDATE players SET id=? WHERE key=?', id, key)
        }
      })
    }
    // Receipts keep the original request, including timestamps from older clients.
    const first = this.sql.exec("SELECT min(substr(date,1,10)) AS day FROM events WHERE length(date)>10").one().day
    if (first) this.storage.transactionSync(() => {
      this.sql.exec("UPDATE events SET date=substr(date,1,10) WHERE length(date)>10")
      this.recalculate(first)
    })
  }

  allocateCircuitId(key) {
    // The alias table reserves identifiers across all organizers.
    for (;;) {
      const [number, letter] = crypto.getRandomValues(new Uint32Array(2))
      const digits = String(number % 100_000_000).padStart(8, '0')
      const id = digits.slice(0, 4) + String.fromCharCode(65 + (letter % 26)) + digits.slice(4)
      if (this.reserveCircuitId(key, id)) return id
    }
  }

  reserveCircuitId(key, id) {
    return this.sql
      .exec('INSERT OR IGNORE INTO aliases VALUES(?,?) RETURNING alias', id, key)
      .toArray().length > 0
  }

  recalculate(start) {
    const sql = this.sql
    const suffix = sql
      .exec(
        'SELECT entries.key,sum(delta) change,sum(wins) wins FROM entries JOIN events ON events.id=entries.event WHERE date>=? GROUP BY entries.key',
        start,
      )
      .toArray()
    for (const { key, change, wins } of suffix)
      sql.exec(
        'UPDATE players SET rating=rating-?, wins=wins-? WHERE key=?',
        change, wins, key,
      )
    sql.exec(
      'DELETE FROM entries WHERE event IN (SELECT id FROM events WHERE date>=?)',
      start,
    )
    for (const row of sql
      .exec(
        'SELECT body,owner FROM events WHERE date>=? ORDER BY date,id',
        start,
      )
      .toArray()) {
      const e = JSON.parse(row.body)
      const participants = new Map()
      for (const p of e.players) {
        const player = sql
          .exec(
            'SELECT players.key, rating FROM aliases JOIN players USING(key) WHERE alias=?',
            row.owner + '/' + p.local,
          )
          .one()
        participants.set(p.local, { ...player, initial: player.rating, wins: 0 })
      }
      for (const [a, b, score] of e.matches) {
        const left = participants.get(a),
          right = participants.get(b)
        if (!left || !right || a === b || ![0, 0.5, 1].includes(score))
          throw Error('Incontro non valido')
        const delta = transfer(
          left.rating,
          right.rating,
          score,
          tiers[e.tier],
        )
        left.rating += delta
        right.rating -= delta
        if (score === 1) left.wins++
        if (score === 0) right.wins++
      }
      for (const { key, rating, initial, wins } of participants.values()) {
        sql.exec(
          'INSERT INTO entries(event,key,delta,wins) VALUES(?,?,?,?)',
          e.id, key, rating - initial, wins,
        )
        if (rating !== initial || wins)
          sql.exec('UPDATE players SET rating=?, wins=wins+? WHERE key=?', rating, wins, key)
      }
    }
  }

  async fetch(req) {
    const sql = this.sql
    if (req.method === 'GET') {
      const url = new URL(req.url)
      if (url.pathname === '/ratings/export')
        return Response.json(sql.exec(`${rankedPlayers} ORDER BY position`).toArray())
      const p = url.searchParams
      const q = p.get('q') || ''
      const pageSize = p.has('pageSize')
        ? Math.min(50, Math.max(1, Number.parseInt(p.get('pageSize'), 10) || 1))
        : 50
      const offset = Math.max(0, (Number.parseInt(p.get('page'), 10) || 1) - 1) * pageSize
      const rows = sql.exec(
        `SELECT * FROM (${rankedPlayers}) WHERE ${matchesSearch} ORDER BY position LIMIT ? OFFSET ?`,
        q, q, p.has('pageSize') ? pageSize : 51, Number.isSafeInteger(offset) ? offset : 0,
      ).toArray()
      if (!p.has('pageSize')) return Response.json(rows)
      const { total } = sql.exec(
        `SELECT count(*) AS total FROM (${publicPlayers}) WHERE ${matchesSearch}`, q, q,
      ).one()
      return Response.json({ rows, total })
    }
    try {
      const event = await req.json()
      const owner = req.headers.get('x-owner')
      const body = JSON.stringify(event)
      const day = String(event.date).slice(0, 10)
      const isoDate = new Date(event.date).toISOString()
      if (
        (event.date !== isoDate && event.date !== isoDate.slice(0, 10)) ||
        !Object.hasOwn(tiers, event.tier) ||
        event.version !== 1 ||
        !event.id ||
        !event.players.length
      )
        throw Error('Torneo non valido')
      return this.storage.transactionSync(() => {
        const old = sql
          .exec('SELECT * FROM events WHERE id=?', event.id)
          .toArray()[0]
        if (old && old.owner !== owner)
          return new Response(null, { status: 403 })
        if (old?.body === body) return Response.json({ revision: old.revision })
        if (event.base !== (old?.revision || 0))
          return Response.json(
            { revision: old?.revision || 0 },
            { status: 409 },
          )
        const ids = new Map()
        for (const p of event.players) {
          if (
            !p.local ||
            !p.name ||
            ids.has(p.local) ||
            (p.official && !/^\d{9,10}$/.test(p.official)) ||
            (p.temporary != null && !isCircuitUdeId(p.temporary))
          )
            throw Error('Identità non valida')
          const local = owner + '/' + p.local
          const lookup = (a) =>
            sql.exec('SELECT key FROM aliases WHERE alias=?', a).toArray()[0]
              ?.key
          const link = isCircuitUdeId(p.link) ? p.link.toUpperCase() : p.link
          const linked = link && lookup(link)
          if (
            link && (!linked || (!isCircuitUdeId(link) && !legacyCircuitId.test(link)))
          )
            throw Error('ID circuito sconosciuto')
          const keys = new Set(
            [lookup(local), p.official && lookup(p.official), linked].filter(
              Boolean,
            ),
          )
          if (keys.size > 1) throw Error('ID in conflitto')
          const knownKey = [...keys][0]
          const key = knownKey || 'C-' + crypto.randomUUID()
          if ([...ids.values()].includes(key))
            throw Error('Giocatore duplicato nel torneo')
          ids.set(p.local, key)
          for (const alias of [local, key, p.official].filter(Boolean))
            sql.exec('INSERT OR IGNORE INTO aliases VALUES(?,?)', alias, key)
          if (knownKey) {
            sql.exec(
              'UPDATE players SET id=COALESCE(?, id), name=? WHERE key=?',
              p.official || null, p.name, key,
            )
          } else {
            let publicId = p.official
            if (!publicId && p.temporary) {
              publicId = p.temporary.toUpperCase()
              if (!this.reserveCircuitId(key, publicId))
                throw Error(TEMPORARY_UDE_CONFLICT)
            }
            sql.exec(
              'INSERT INTO players(key,id,name,rating) VALUES(?,?,?,2500)',
              key, publicId || this.allocateCircuitId(key), p.name,
            )
          }
        }
        const revision = event.base + 1
        const start = old && old.date < day ? old.date : day
        sql.exec(
          'INSERT INTO revisions VALUES(?,?,?)',
          event.id,
          revision,
          body,
        )
        sql.exec(
          'INSERT OR REPLACE INTO events VALUES(?,?,?,?,?)',
          event.id,
          owner,
          revision,
          body,
          day,
        )
        this.recalculate(start)
        return Response.json({ revision })
      })
    } catch (error) {
      const message = error instanceof Error && error.message === TEMPORARY_UDE_CONFLICT
        ? TEMPORARY_UDE_CONFLICT
        : 'Verificare identità, categoria e risultati.'
      return new Response(message, { status: 422 })
    }
  }
}
