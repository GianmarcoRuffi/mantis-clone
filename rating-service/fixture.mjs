import { DatabaseSync } from 'node:sqlite'
import worker, { League } from './worker.mjs'
export function fixture() {
  const db = new DatabaseSync(':memory:')
  const context = {
    storage: {
      sql: {
        exec(query, ...args) {
          if (query.includes(';')) {
            db.exec(query)
            return
          }
          const rows = db.prepare(query).all(...args)
          return { toArray: () => rows, one: () => rows[0] }
        },
      },
      transactionSync(fn) {
        db.exec('BEGIN')
        try {
          const result = fn()
          db.exec('COMMIT')
          return result
        } catch (e) {
          db.exec('ROLLBACK')
          throw e
        }
      },
    },
  }
  let league = new League(context)
  const fetch = (req) =>
    worker.fetch(req, {
      ORGANIZERS: '{"shop":"test","other":"second"}',
      LEAGUE: { idFromName: () => 1, get: () => league },
    })
  const players = ['A', 'B'].map((local, i) => ({
    local,
    name: 'Test ' + local,
    official: '00000000' + i,
  }))
  const event = (id, day, scores) => ({
    id,
    version: 1,
    base: 0,
    tier: 'Finale',
    date: new Date(Date.UTC(2026, 0, day)).toISOString(),
    players,
    matches: scores.map((s) => ['A', 'B', s]),
  })
  const post = (e, key = 'test') =>
    fetch(
      new Request('http://local/tournaments', {
        method: 'POST',
        body: JSON.stringify(e),
        headers: { Authorization: 'Bearer ' + key },
      }),
    )
  const ratings = async () =>
    await (await fetch(new Request('http://local/ratings'))).json()
  return {
    fetch, event, post, ratings, db,
    reopen() { league = new League(context) },
  }
}
