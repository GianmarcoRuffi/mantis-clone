'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useFormStatus } from 'react-dom'
import { ScrollRegion } from './scroll-region'
import { pairingDisplayRows, type PairingMatch } from '@/lib/pairing-display'
import {
  advanceRound,
  finalizeSwiss,
  saveManualPairings,
  submitMatchResult,
  dropPlayer,
  restorePlayer,
} from '@/lib/actions'

type Match = PairingMatch
type Player = { id: string; name: string; firstName: string; lastName: string; dropped: boolean }
type Draft = {
  id?: string
  tableNumber: number | null
  player1Id: string
  player2Id: string | null
  isBye: boolean
}
type Standing = {
  rank: number | null
  player: { firstName: string; lastName: string }
  matchPoints: number
  tiebreaker1: number
  tiebreaker2: number
  tiebreaker3: number
}
export function ActionButton({
  children,
  disabled = false,
}: {
  children: React.ReactNode
  disabled?: boolean
}) {
  const { pending } = useFormStatus()
  return (
    <button
      disabled={disabled || pending}
      className="rounded border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40"
    >
      {pending ? 'Salvataggio…' : children}
    </button>
  )
}
function AutoSubmitInput(props: {
  type: 'radio' | 'checkbox'
  'aria-label': string
  name?: string
  value?: string
  checked: boolean
  disabled: boolean
}) {
  const { pending } = useFormStatus()
  return (
    <>
      <input
        {...props}
        disabled={props.disabled || pending}
        onChange={(event) => event.currentTarget.form?.requestSubmit()}
      />
      {pending && (
        <span role="status" className="absolute right-0 top-full whitespace-nowrap text-xs text-slate-600">
          Salvataggio…
        </span>
      )}
    </>
  )
}

export function TournamentWorkspace({
  id,
  currentRound,
  roundCount,
  selectedRound,
  matches,
  players,
  standings,
  standingsRound,
  editable,
  swissFrozen,
  resultsEditable,
  currentRoundFinalized,
  active,
  elimination,
  canAdvance,
  baseline,
  initialView,
  extraActions,
}: {
  id: string
  currentRound: number
  roundCount: number
  selectedRound: number
  matches: Match[]
  players: Player[]
  standings: Standing[]
  standingsRound: number
  editable: boolean
  currentRoundFinalized: boolean
  swissFrozen: boolean
  resultsEditable: boolean
  active: boolean
  elimination: boolean
  canAdvance: boolean
  baseline: string
  initialView: string
  extraActions: React.ReactNode
}) {
  const router = useRouter()
  const [historyUnlocked, setHistoryUnlocked] = useState(false)
  const historical = selectedRound < currentRound || currentRoundFinalized
  const canEditResult = resultsEditable && (!historical || historyUnlocked)
  const [selectedId, setSelectedId] = useState(
    matches.find((m) => m.player2Id || m.isBye)?.id ?? '',
  )
  const [tableInput, setTableInput] = useState<string | null>(null)
  const [missing, setMissing] = useState(false)
  const [sort, setSort] = useState<'table' | 'name'>('table')
  const [manual, setManual] = useState(false)
  const name = (pid: string | null) =>
    players.find((p) => p.id === pid)?.name ?? '—'
  const selected =
    tableInput !== null
      ? matches.find(
          (m) => m.tableNumber === Number(tableInput) && tableInput !== '',
        )
      : (matches.find((m) => m.id === selectedId) ??
        matches.find((m) => m.player2Id || m.isBye))
  const isStandings = initialView === 'standings'
  const visible = pairingDisplayRows(matches, players, sort, missing)
  const href = (round: number, view = initialView) =>
    `/tournaments/${id}?round=${round}&view=${view}`
  return (
    <>
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_330px]">
        <section
          className="min-w-0"
          aria-label={isStandings ? 'Classifica' : 'Abbinamenti'}
        >
          <div className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
            <label>
              <input
                type="radio"
                name="sort"
                checked={sort === 'table'}
                onChange={() => setSort('table')}
                disabled={isStandings}
              />{' '}
              Per tavolo
            </label>
            <label>
              <input
                type="radio"
                name="sort"
                checked={sort === 'name'}
                onChange={() => setSort('name')}
                disabled={isStandings}
              />{' '}
              Per nome
            </label>
            <label>
              <input
                type="checkbox"
                checked={missing}
                onChange={(e) => setMissing(e.target.checked)}
                disabled={isStandings}
              />{' '}
              Solo risultati mancanti
            </label>
          </div>
          <ScrollRegion label={isStandings ? 'Classifica' : 'Abbinamenti'} bottomSpace={32} className="rounded border bg-white">
            {isStandings ? (
              <>
                <p className="border-b bg-slate-50 px-3 py-2 text-sm">
                  {standingsRound
                    ? `Situazione dopo il round ${standingsRound}`
                    : 'Nessun round completo.'}
                </p>
                <table
                  aria-label="Classifica"
                  className="w-full min-w-[28rem] text-left text-sm"
                >
                  <thead className="border-b bg-slate-50">
                    <tr>
                      {['#', 'Nome', 'Pts', 'T1', 'T2', 'T3'].map((h) => (
                        <th className="px-3 py-1" key={h}>
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {standings.map((s, i) => (
                      <tr key={i} className="border-b border-slate-300">
                        <td className="px-3 py-1">{s.rank ?? i + 1}</td>
                        <td className="px-3 py-1">
                          {s.player.lastName} {s.player.firstName}
                        </td>
                        <td className="px-3 py-1 font-bold">{s.matchPoints}</td>
                        {[s.tiebreaker1, s.tiebreaker2, s.tiebreaker3].map(
                          (n, j) => (
                            <td className="px-3 py-1" key={j}>
                              {n > 0 ? `+${n}` : n}
                            </td>
                          ),
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
                {!standings.length && (
                  <p className="p-5 text-center text-slate-600">
                    Nessuna classifica disponibile.
                  </p>
                )}
              </>
            ) : (
              <>
                <table
                  aria-label="Abbinamenti"
                  className="w-full min-w-[36rem] text-left text-sm"
                >
                  <thead className="border-b bg-slate-50">
                    <tr>
                      {['Tavolo', 'Giocatore', 'Avversario', 'Risultato'].map(
                        (h) => (
                          <th key={h} className="px-3 py-1">
                            {h}
                          </th>
                        ),
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {visible.map(({ key, match: m, playerId, opponentId, winnerId }) => (
                      <tr
                        key={key}
                        onClick={() => {
                          setTableInput(null)
                          setSelectedId(m.id)
                        }}
                        className={`cursor-pointer border-b border-slate-300 ${selected?.id === m.id ? 'bg-mantis-50' : 'hover:bg-slate-50'}`}
                      >
                        <td className="px-3 py-1">
                          <button
                            aria-label={`Seleziona tavolo ${m.tableNumber ?? 'senza numero'}${sort === 'name' ? ` · ${name(playerId)}` : ''}`}
                            aria-pressed={selected?.id === m.id}
                            className="min-w-8 rounded border px-2 py-0 font-semibold"
                            onClick={() => {
                              setTableInput(null)
                              setSelectedId(m.id)
                            }}
                          >
                            {m.tableNumber ?? '—'}
                          </button>
                        </td>
                        <td className={`px-3 py-1 ${winnerId && winnerId === playerId ? "bg-green-100" : ""}`}>
                          {players.find((p) => p.id === playerId)
                            ?.dropped && <svg role="img" aria-label="Drop" viewBox="0 0 16 16" className="mr-1 inline-block h-4 w-4"><path d="M3 3L13 13M13 3L3 13" stroke="black" strokeWidth="5" strokeLinecap="round" /><path d="M3 3L13 13M13 3L3 13" stroke="#dc2626" strokeWidth="3" strokeLinecap="round" /></svg>}
                          {name(playerId)}
                        </td>
                        <td className={`px-3 py-1 ${winnerId && winnerId === opponentId ? "bg-green-100" : ""}`}>
                          {players.find((p) => p.id === opponentId)
                            ?.dropped && <svg role="img" aria-label="Drop" viewBox="0 0 16 16" className="mr-1 inline-block h-4 w-4"><path d="M3 3L13 13M13 3L3 13" stroke="black" strokeWidth="5" strokeLinecap="round" /><path d="M3 3L13 13M13 3L3 13" stroke="#dc2626" strokeWidth="3" strokeLinecap="round" /></svg>}
                          {m.isBye ? '- BYE -' : name(opponentId)}
                        </td>
                        <td className="px-3 py-1">
                          {m.isBye
                            ? 'BYE'
                            : m.result === 'P1_WIN'
                              ? `Vince ${name(m.player1Id)}`
                              : m.result === 'P2_WIN'
                                ? `Vince ${name(m.player2Id)}`
                                : m.result === 'PENDING'
                                  ? 'Non riportato'
                                  : 'Risultato storico non supportato'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {!visible.length && (
                  <p className="p-5 text-center text-slate-600">
                    {selectedRound
                      ? 'Nessun incontro da mostrare.'
                      : 'Iscrivi i giocatori e abbina il primo round.'}
                  </p>
                )}
              </>
            )}
          </ScrollRegion>
        </section>
        <aside className="min-w-0" aria-label="Controlli torneo">
          <ScrollRegion label="Comandi torneo" bottomSpace={32} className="space-y-3">
          <div className="flex flex-wrap gap-2">
            {!elimination && currentRound >= roundCount && (
              <form action={finalizeSwiss.bind(null, id)}>
                <ActionButton disabled={swissFrozen || !active || matches.some(m => m.result === 'PENDING') || selectedRound !== currentRound}>
                  Classifica finale
                </ActionButton>
              </form>
            )}
            {(currentRound < roundCount || canAdvance) && (
              <form action={advanceRound.bind(null, id, currentRound)}>
                <ActionButton disabled={!canAdvance}>{`Abbina round ${currentRound + 1}`}</ActionButton>
              </form>
            )}
            <button
              disabled={!editable}
              onClick={() => setManual(true)}
              className="rounded border bg-white px-3 py-1.5 text-sm disabled:opacity-40"
            >
              Abbinamenti manuali
            </button>
            {extraActions}
          </div>
          <section className="rounded border bg-slate-50 p-3">
            <h2 className="mb-2 font-semibold">Round selezionato</h2>
            <label className="block text-sm">
              Round{' '}
              <select
                aria-label="Round selezionato"
                value={selectedRound}
                onChange={(e) => router.push(href(Number(e.target.value)))}
                className="ml-2 rounded border bg-white px-2 py-1"
              >
                {!currentRound && <option value={0}>—</option>}
                {Array.from({ length: currentRound }, (_, i) => (
                  <option key={i + 1} value={i + 1}>
                    {i + 1}
                    {i + 1 === currentRound ? ' · corrente' : ''}
                  </option>
                ))}
              </select>
            </label>
            <div className="mt-2 flex flex-wrap gap-3 text-sm">
              {selectedRound > 1 && (
                <Link className="underline" href={href(selectedRound - 1)}>
                  Round precedente
                </Link>
              )}
              {selectedRound < currentRound && (
                <Link className="underline" href={href(selectedRound + 1)}>
                  Round successivo
                </Link>
              )}
            </div>
          </section>
          <section
            className="rounded border p-3"
            aria-label="Inserimento risultati"
          >
            <h2 className="mb-2 font-semibold">Risultati per tavolo</h2>
            {historical && resultsEditable && <button type="button" aria-pressed={historyUnlocked} onClick={() => setHistoryUnlocked(!historyUnlocked)} className="mb-3 rounded border px-3 py-1.5 text-sm">{historyUnlocked ? '🔓 Blocca modifica' : '🔒 Sblocca modifica'}</button>}
            <label className="text-sm">
              Tavolo{' '}
              <input
                aria-label="Numero tavolo"
                type="number"
                min="1"
                value={tableInput ?? selected?.tableNumber ?? ''}
                onChange={(e) => setTableInput(e.target.value)}
                className="ml-2 w-20 rounded border px-2 py-1"
              />
            </label>
            {selected ? (
              <div
                className="mt-3 space-y-2"
                key={`${selected.id}-${selected.result}`}
              >
                {[selected.player1Id, selected.player2Id].map(
                  (pid, index) =>
                    pid && (
                      <div
                        key={pid}
                        className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded border p-2"
                      >
                        <span className="min-w-0 break-words text-sm font-medium">{name(pid)}</span>
                        <div className="relative flex gap-3">
                          <form action={submitMatchResult}>
                            <input type="hidden" name="allowHistoricalEdit" value={String(historyUnlocked)} />
                            <input type="hidden" name="expectedRound" value={currentRound} />
                            <input type="hidden" name="expectedResult" value={selected.result} />
                            <input
                              type="hidden"
                              name="tournamentId"
                              value={id}
                            />
                            <input
                              type="hidden"
                              name="matchId"
                              value={selected.id}
                            />
                            <label className="text-sm">
                              <AutoSubmitInput
                                type="radio"
                                aria-label={`Vince ${name(pid)}`}
                                name="winnerId"
                                value={pid}
                                checked={
                                  selected.result ===
                                  (index === 0 ? 'P1_WIN' : 'P2_WIN')
                                }
                                disabled={!canEditResult || selected.isBye}
                              />{' '}
                              Vince
                            </label>
                          </form>
                          <form
                            action={(players.find((p) => p.id === pid)?.dropped
                              ? restorePlayer
                              : dropPlayer
                            ).bind(null, pid, id)}
                          >
                            <label className="text-sm">
                              <AutoSubmitInput
                                aria-label={`Drop ${name(pid)}`}
                                type="checkbox"
                                checked={
                                  players.find((p) => p.id === pid)?.dropped ??
                                  false
                                }
                                disabled={
                                  swissFrozen || !active || selectedRound !== currentRound
                                }
                              />{' '}
                              Drop
                            </label>
                          </form>
                        </div>
                      </div>
                    ),
                )}
                {selected.isBye ? (
                  <p className="text-sm">BYE assegnato</p>
                ) : (
                  <form action={submitMatchResult}>
                            <input type="hidden" name="allowHistoricalEdit" value={String(historyUnlocked)} />
                            <input type="hidden" name="expectedRound" value={currentRound} />
                            <input type="hidden" name="expectedResult" value={selected.result} />
                    <input type="hidden" name="tournamentId" value={id} />
                    <input type="hidden" name="matchId" value={selected.id} />
                    <input type="hidden" name="winnerId" value="" />
                    <ActionButton
                      disabled={!editable || selected.result === 'PENDING'}
                    >
                      Non riportato
                    </ActionButton>
                  </form>
                )}
                {!resultsEditable && (
                  <p className="text-xs text-slate-600">
                    Risultati in sola lettura.
                  </p>
                )}
              </div>
            ) : (
              <p className="mt-3 text-sm text-slate-600">
                {tableInput
                  ? 'Nessun incontro per questo numero di tavolo.'
                  : 'Seleziona un tavolo dalla tabella.'}
              </p>
            )}
          </section>
          </ScrollRegion>
        </aside>
      </div>
      {manual && (
        <ManualPairing
          id={id}
          round={currentRound}
          baseline={baseline}
          matches={matches}
          players={players}
          close={() => setManual(false)}
        />
      )}
    </>
  )
}

function ManualPairing({
  id,
  round,
  baseline,
  matches,
  players,
  close,
}: {
  id: string
  round: number
  baseline: string
  matches: Match[]
  players: Player[]
  close: () => void
}) {
  const dialogRef = useRef<HTMLElement>(null)
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    dialogRef.current?.focus()
    return () => {
      document.body.style.overflow = previousOverflow
      previous?.focus()
    }
  }, [])
  const initial = matches
    .filter(
      (m) => m.player1Id && (m.player2Id || m.isBye || m.result !== 'PENDING'),
    )
    .map((m) => ({
      id: m.id,
      tableNumber: m.tableNumber,
      player1Id: m.player1Id!,
      player2Id: m.player2Id,
      isBye: m.isBye,
    }))
  const [draft, setDraft] = useState<Draft[]>(initial)
  const [selected, setSelected] = useState<number | null>(null)
  const [poolSelection, setPoolSelection] = useState<string[]>([])
  const name = (pid: string) => players.find((p) => p.id === pid)?.name ?? pid
  const allIds = Array.from(
    new Set(
      matches.flatMap((m) =>
        [m.player1Id, m.player2Id].filter((v): v is string => Boolean(v)),
      ),
    ),
  )
  const pool = allIds.filter(
    (pid) => !draft.some((m) => m.player1Id === pid || m.player2Id === pid),
  )
  const split = () => {
    if (selected === null) return
    setDraft(draft.filter((_, i) => i !== selected))
    setSelected(null)
    setPoolSelection([])
  }
  const pair = () => {
    if (poolSelection.length !== 2) return
    const used = new Set(draft.map((m) => m.tableNumber))
    let table = 1
    while (used.has(table)) table++
    setDraft([
      ...draft,
      {
        tableNumber: table,
        player1Id: poolSelection[0],
        player2Id: poolSelection[1],
        isBye: false,
      },
    ])
    setPoolSelection([])
  }
  const payload = [
    ...draft,
    ...pool.map((pid) => ({
      tableNumber: null,
      player1Id: pid,
      player2Id: null,
      isBye: true,
    })),
  ]
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-950/50 p-3">
      <section
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="manual-title"
        onKeyDown={(e) => {
          if (e.key === 'Escape') close()
          if (e.key === 'Tab') {
            const items = Array.from(
              dialogRef.current?.querySelectorAll<HTMLElement>(
                'button:not(:disabled), input:not(:disabled), [tabindex="0"]',
              ) ?? [],
            )
            const first = items[0],
              last = items[items.length - 1]
            if (
              e.shiftKey &&
              (document.activeElement === first ||
                document.activeElement === dialogRef.current)
            ) {
              e.preventDefault()
              last?.focus()
            } else if (
              !e.shiftKey &&
              (document.activeElement === last ||
                document.activeElement === dialogRef.current)
            ) {
              e.preventDefault()
              first?.focus()
            }
          }
        }}
        className="max-h-[calc(100dvh-1.5rem)] w-full max-w-5xl overflow-y-auto rounded-lg bg-white p-5 shadow-xl"
      >
        <h2 id="manual-title" className="text-xl font-bold">
          Abbinamenti manuali
        </h2>
        <p className="mt-1 text-sm text-slate-600">
          Le modifiche vengono applicate solo con Salva ed esci. I giocatori
          rimasti senza avversario riceveranno un BYE.
        </p>
        <div className="my-5 grid gap-4 md:grid-cols-[1fr_auto_1fr]">
          <section>
            <h3 className="mb-2 font-semibold">Abbinamenti</h3>
            <div
              role="listbox"
              aria-label="Incontri da separare"
              tabIndex={0}
              className="min-h-32 max-h-[min(45dvh,24rem)] overflow-auto rounded border"
            >
              {draft.map((m, i) => (
                <button
                  type="button"
                  role="option"
                  aria-selected={selected === i}
                  key={m.id ?? `${m.player1Id}-${i}`}
                  onClick={() => setSelected(i)}
                  onDoubleClick={() => {
                    setDraft(draft.filter((_, j) => j !== i))
                    setSelected(null)
                  }}
                  className={`block w-full border-b p-3 text-left text-sm ${selected === i ? 'bg-mantis-100' : 'hover:bg-slate-50'}`}
                >
                  {m.tableNumber ?? '—'} · {name(m.player1Id)} —{' '}
                  {m.isBye ? 'BYE' : m.player2Id ? name(m.player2Id) : '—'}
                </button>
              ))}
            </div>
          </section>
          <div className="flex flex-wrap items-center justify-center gap-2 md:flex-col">
            <button
              className="rounded border p-2 disabled:opacity-40"
              disabled={selected === null}
              onClick={split}
            >
              Split →
            </button>
            <button
              className="rounded border p-2 disabled:opacity-40"
              disabled={poolSelection.length !== 2}
              onClick={pair}
            >
              ← Abbina
            </button>
            <button
              className="rounded border p-2"
              onClick={() => setPoolSelection([])}
            >
              Svuota selezione
            </button>
          </div>
          <section>
            <h3 className="mb-2 font-semibold">
              Giocatori senza avversario / BYE
            </h3>
            <div role="region" aria-label="Giocatori senza avversario" tabIndex={0} className="min-h-32 max-h-[min(45dvh,24rem)] overflow-auto rounded border">
              {pool.map((pid) => (
                <label key={pid} className="flex gap-3 border-b p-3 text-sm">
                  <input
                    type="checkbox"
                    aria-label={`Abbina ${name(pid)}`}
                    checked={poolSelection.includes(pid)}
                    disabled={
                      !poolSelection.includes(pid) && poolSelection.length >= 2
                    }
                    onChange={(e) =>
                      setPoolSelection(
                        e.target.checked
                          ? [...poolSelection, pid]
                          : poolSelection.filter((p) => p !== pid),
                      )
                    }
                  />
                  {name(pid)}
                </label>
              ))}
              {!pool.length && (
                <p className="p-3 text-sm text-slate-500">
                  Nessun giocatore da abbinare.
                </p>
              )}
            </div>
          </section>
        </div>
        <div className="flex justify-end gap-3 border-t pt-4">
          <button className="rounded border px-4 py-2 text-sm" onClick={close}>
            Annulla
          </button>
          <form
            action={async (data) => {
              try {
                await saveManualPairings(data)
              } finally {
                close()
              }
            }}
          >
            <input type="hidden" name="tournamentId" value={id} />
            <input type="hidden" name="round" value={round} />
            <input type="hidden" name="baseline" value={baseline} />
            <input type="hidden" name="draft" value={JSON.stringify(payload)} />
            <ActionButton>Salva ed esci</ActionButton>
          </form>
        </div>
      </section>
    </div>
  )
}
