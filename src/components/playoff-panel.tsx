import { advancePlayoff, cancelTop8, generateTop8, savePlayoffResult } from '@/lib/actions'
import { ConfirmSubmitButton } from './confirm-submit-button'

type Tournament = { id: string; progress: string; swissFinalized: boolean; roundCount: number; playoffSeeds: { playerId: string; seed: number }[]; playoffMatches: { id: string; stage: number; tableNumber: number; player1Id: string; player2Id: string; winnerId: string | null }[]; enrollments: { playerId: string; dropped: boolean; player: { firstName: string; lastName: string } }[] }
export function PlayoffPanel({ tournament: t }: { tournament: Tournament }) {
  const name = (id: string) => { const p = t.enrollments.find(e => e.playerId === id)?.player; return p ? `${p.lastName} ${p.firstName}` : id }
  const active = t.progress === 'ACTIVE'
  const stage = Math.max(0, ...t.playoffMatches.map(m => m.stage))
  const final = t.playoffMatches.find(m => m.stage === 3)
  if (!stage && !t.swissFinalized) return null
  return <section className="space-y-2 rounded border p-3">
    {t.swissFinalized && <p className="font-semibold">Classifica finale Swiss confermata</p>}
    {!stage && t.swissFinalized && t.roundCount >= 5 && active && <form action={generateTop8.bind(null,t.id)}><button disabled={t.enrollments.filter(e => !e.dropped).length < 8} className="rounded bg-mantis-700 p-2 text-white disabled:opacity-40">Genera abbinamenti Top 8</button></form>}
    {stage > 0 && <>
      <h2 className="text-xl font-bold">Top 8</h2>
      {final?.winnerId && <p className="rounded bg-green-100 p-3 font-bold">Campione: {name(final.winnerId)}</p>}
      {[1,2,3].filter(s => s <= stage).map(s => <details key={s} open><summary className="font-semibold">{['Quarti di finale','Semifinali','Finale'][s-1]}</summary>
        <a className="text-sm underline" href={`/tournaments/${t.id}/pdf?type=playoff&stage=${s}`}>Scarica abbinamenti PDF</a>
        <div role="region" aria-label={`Incontri ${['quarti di finale', 'semifinali', 'finale'][s-1]}`} tabIndex={0} className="max-h-[min(40dvh,24rem)] overflow-auto">
        {t.playoffMatches.filter(m => m.stage === s).map(m => <form key={`${m.id}-${m.winnerId}`} action={savePlayoffResult} className="my-2 flex flex-wrap items-center gap-2 rounded border p-3">
          <span>Tavolo {m.tableNumber}</span>
          <input type="hidden" name="tournamentId" value={t.id}/><input type="hidden" name="matchId" value={m.id}/><input type="hidden" name="expectedWinner" value={m.winnerId ?? ''}/><input type="hidden" name="clearLater" value={String(s < stage)}/>
          {[m.player1Id,m.player2Id].map(pid => <label key={pid} className={`p-2 ${m.winnerId === pid ? 'bg-green-100' : ''}`}><input required disabled={!active} type="radio" name="winnerId" value={pid} defaultChecked={m.winnerId === pid}/> #{t.playoffSeeds.find(p => p.playerId === pid)?.seed} {name(pid)}</label>)}
          <ConfirmSubmitButton disabled={!active} confirmMessage={s < stage ? 'La correzione elimina semifinali/finale successive e i loro risultati. Continuare?' : 'Salvare il vincitore?'} className="rounded border p-2">Salva vincitore</ConfirmSubmitButton>
        </form>)}
        </div>
      </details>)}
      {stage < 3 && active && <form action={advancePlayoff.bind(null,t.id,stage)}><button className="rounded border p-2" disabled={t.playoffMatches.filter(m => m.stage === stage).some(m => !m.winnerId)}>{stage === 1 ? 'Genera semifinali' : 'Genera finale'}</button></form>}
      {active && <form action={cancelTop8.bind(null,t.id)}><ConfirmSubmitButton confirmMessage="Annullare tutta la Top 8 e cancellarne i risultati?" className="rounded border p-2 text-red-700">Annulla Top 8</ConfirmSubmitButton></form>}
    </>}
  </section>
}
