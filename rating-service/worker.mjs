import { tiers, transfer } from '../src/lib/rating.ts'

import { page } from './page.mjs'

const circuitId = /^[0-9]{4}[A-Z][0-9]{4}$/i
const legacyCircuitId = /^C-[a-f0-9-]{36}$/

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
    } else if (req.method !== 'GET' || path !== '/ratings')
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
  }

  allocateCircuitId(key) {
    // The alias table reserves identifiers across all organizers.
    for (;;) {
      const [number, letter] = crypto.getRandomValues(new Uint32Array(2))
      const digits = String(number % 100_000_000).padStart(8, '0')
      const id = digits.slice(0, 4) + String.fromCharCode(65 + (letter % 26)) + digits.slice(4)
      const reservation = this.sql
        .exec('INSERT OR IGNORE INTO aliases VALUES(?,?) RETURNING alias', id, key)
        .toArray()
      if (reservation.length) return id
    }
  }
  async fetch(req) {
    const sql = this.sql
    if (req.method === 'GET') {
      const p = new URL(req.url).searchParams
      const rows = sql.exec(
        'SELECT * FROM (SELECT rank() OVER(ORDER BY rating DESC) position,id,name,rating FROM players WHERE EXISTS (SELECT 1 FROM entries WHERE entries.key=players.key)) WHERE instr(lower(name),lower(?)) OR instr(lower(id),lower(?)) ORDER BY rating DESC,name,id LIMIT 51 OFFSET ?',
        p.get('q') || '',
        p.get('q') || '',
        50 * Math.max(0, Number.parseInt(p.get('page')) - 1 || 0),
      )
      return Response.json(rows.toArray())
    }
    try {
      const event = await req.json()
      const owner = req.headers.get('x-owner')
      const body = JSON.stringify(event)
      if (
        !Object.hasOwn(tiers, event.tier) ||
        event.version !== 1 ||
        !event.id ||
        new Date(event.date).toISOString() !== event.date ||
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
            (p.official && !/^\d{9,10}$/.test(p.official))
          )
            throw Error('Identità non valida')
          const local = owner + '/' + p.local
          const lookup = (a) =>
            sql.exec('SELECT key FROM aliases WHERE alias=?', a).toArray()[0]
              ?.key
          const link = circuitId.test(p.link) ? p.link.toUpperCase() : p.link
          const linked = link && lookup(link)
          if (
            link && (!linked || (!circuitId.test(link) && !legacyCircuitId.test(link)))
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
            sql.exec(
              'INSERT INTO players VALUES(?,?,?,2500)',
              key, p.official || this.allocateCircuitId(key), p.name,
            )
          }
        }
        const revision = event.base + 1
        const start = old && old.date < event.date ? old.date : event.date
        const suffix = sql
          .exec(
            'SELECT entries.key,sum(delta) change FROM entries JOIN events ON events.id=entries.event WHERE date>=? GROUP BY entries.key',
            start,
          )
          .toArray()
        for (const { key, change } of suffix)
          sql.exec(
            'UPDATE players SET rating=rating-? WHERE key=?',
            change,
            key,
          )
        sql.exec(
          'DELETE FROM entries WHERE event IN (SELECT id FROM events WHERE date>=?)',
          start,
        )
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
          event.date,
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
            participants.set(p.local, { ...player, initial: player.rating })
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
          }
          for (const { key, rating, initial } of participants.values()) {
            sql.exec(
              'INSERT INTO entries(event,key,delta) VALUES(?,?,?)',
              e.id,
              key,
              rating - initial,
            )
            if (rating !== initial)
              sql.exec('UPDATE players SET rating=? WHERE key=?', rating, key)
          }
        }
        return Response.json({ revision })
      })
    } catch {
      return new Response('Verificare identità, categoria e risultati.', {
        status: 422,
      })
    }
  }
}
