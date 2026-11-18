import { existsSync, mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { execFileSync } from 'node:child_process'
import { PrismaClient } from '@prisma/client'
import { alignLegacyRules } from '../src/lib/legacy-rules-migration'
import type { TournamentSnapshotPayload } from '../src/lib/tournament-snapshots'

const args = process.argv.slice(2)
if (args.length !== 2 || args[0] !== '--database') throw new Error('Uso: tsx scripts/align-legacy-rules.ts --database percorso.db')
const databasePath = resolve(args[1])
if (!existsSync(databasePath)) throw new Error('Database inesistente.')
const backupDir = resolve('.legacy-local/backups')
mkdirSync(backupDir, { recursive: true })
const backupPath = resolve(backupDir, `${databasePath.split('/').at(-1)}-${Date.now()}.db`)
// SQLite backup API also captures WAL contents consistently.
execFileSync('python3', ['-c', 'import sqlite3,sys; source=sqlite3.connect(sys.argv[1]); target=sqlite3.connect(sys.argv[2]); source.backup(target); target.close(); source.close()', databasePath, backupPath])
const prisma = new PrismaClient({ datasources: { db: { url: `file:${databasePath}` } } })

async function main() {
  const counts = await prisma.$transaction(async tx => {
    const tournaments = await tx.tournament.findMany({ include: { enrollments: true, matches: true, standings: true, playoffSeeds: true, playoffMatches: true } })
    let matchesChanged = 0, standingsChanged = 0, snapshotsChanged = 0, quartersChanged = 0
    for (const t of tournaments) {
      const totalBefore = matchesChanged + standingsChanged + snapshotsChanged + quartersChanged
      const before = { tournament: t, enrollments: t.enrollments, matches: t.matches, standings: t.standings, playoffSeeds: t.playoffSeeds, playoffMatches: t.playoffMatches }
      const after = alignLegacyRules(before)
      for (let i = 0; i < t.matches.length; i++) {
        const a = after.matches[i], b = t.matches[i]
        if (a.gamesWon1 === b.gamesWon1 && a.gamesWon2 === b.gamesWon2) continue
        await tx.match.update({ where: { id: a.id }, data: { gamesWon1: a.gamesWon1, gamesWon2: a.gamesWon2 } })
        matchesChanged++
      }
      for (let i = 0; i < t.standings.length; i++) {
        const a = after.standings[i], b = t.standings[i]
        const data = { matchPoints: a.matchPoints, tiebreaker1: a.tiebreaker1, tiebreaker2: a.tiebreaker2, tiebreaker3: a.tiebreaker3, gamesWon: a.gamesWon, gamesLost: a.gamesLost, gamesDrawn: a.gamesDrawn, rank: a.rank }
        if (Object.entries(data).every(([key, value]) => b[key as keyof typeof b] === value)) continue
        await tx.standing.update({ where: { id: a.id }, data })
        standingsChanged++
      }
      const quarters = after.playoffMatches?.filter(a => a.tableNumber !== t.playoffMatches.find(b => b.id === a.id)?.tableNumber) ?? []
      // Move aside first to respect the unique (tournament,stage,table) constraint.
      for (const m of quarters) await tx.playoffMatch.update({ where: { id: m.id }, data: { tableNumber: -m.tableNumber } })
      for (const m of quarters) await tx.playoffMatch.update({ where: { id: m.id }, data: { tableNumber: m.tableNumber } })
      quartersChanged += quarters.length
      const snapshots = await tx.tournamentSnapshot.findMany({ where: { tournamentId: t.id } })
      for (const snapshot of snapshots) {
        const original = JSON.parse(snapshot.data) as TournamentSnapshotPayload
        const data = JSON.stringify(alignLegacyRules(original))
        if (data === snapshot.data) continue
        await tx.tournamentSnapshot.update({ where: { id: snapshot.id }, data: { data } })
        snapshotsChanged++
      }
      if (totalBefore !== matchesChanged + standingsChanged + snapshotsChanged + quartersChanged) {
        await tx.tournamentRoundRecovery.deleteMany({ where: { tournamentId: t.id } })
      }
    }
    return { tournaments: tournaments.length, matchesChanged, standingsChanged, snapshotsChanged, quartersChanged }
  }, { timeout: 60_000 })
  console.log(JSON.stringify({ databasePath, backupPath, ...counts }))
}
main().catch(error => { console.error(error); process.exitCode = 1 }).finally(() => prisma.$disconnect())
