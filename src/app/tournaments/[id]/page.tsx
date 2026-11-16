import Link from 'next/link'
import { automaticRounds } from '@/lib/tournament-rules'
import { PlayoffPanel } from '@/components/playoff-panel'

import { prisma } from '@/lib/db'
import {
  closeTournament,
  configureRounds,
  createAndEnrollPlayer,
  deleteTournament,
  dropPlayer,
  enrollPlayer,
  repairCurrentRound,
  removeEnrollment,
  reopenTournament,
  restoreLatestCheckpoint,
  restorePlayer,
  undoLastRound,
} from '@/lib/actions'
import { MATCH_RESULT, TOURN_PROGRESS } from '@/lib/constants'
import { calculateStandings } from '@/lib/standings'
import { PlayerPicker } from '@/components/player-picker'
import { ConfirmSubmitButton } from '@/components/confirm-submit-button'
import { TournamentWorkspace } from '@/components/tournament-workspace'
import { manualPairingFingerprint } from '@/lib/manual-pairing'

function tournamentStatusMessage(status?: string) {
  switch (status) {
    case 'player-already-enrolled':
      return {
        className: 'border-amber-200 bg-amber-50 text-amber-800',
        text: 'Il giocatore selezionato risulta gia iscritto al torneo.',
      }
    case 'player-enrolled':
      return {
        className: 'border-emerald-200 bg-emerald-50 text-emerald-800',
        text: 'Giocatore iscritto correttamente al torneo.',
      }
    case 'player-created-enrolled':
      return {
        className: 'border-emerald-200 bg-emerald-50 text-emerald-800',
        text: 'Nuovo giocatore creato e iscritto correttamente.',
      }
    case 'enrollment-removed':
      return {
        className: 'border-emerald-200 bg-emerald-50 text-emerald-800',
        text: 'Iscrizione rimossa dal torneo.',
      }
    case 'player-dropped':
      return {
        className: 'border-emerald-200 bg-emerald-50 text-emerald-800',
        text: 'Drop del giocatore registrato.',
      }
    case 'player-restored':
      return {
        className: 'border-emerald-200 bg-emerald-50 text-emerald-800',
        text: 'Giocatore ripristinato nel torneo.',
      }
    case 'match-updated':
      return {
        className: 'border-emerald-200 bg-emerald-50 text-emerald-800',
        text: 'Risultato del match aggiornato.',
      }
    case 'manual-pairing-split':
      return {
        className: 'border-indigo-200 bg-indigo-50 text-indigo-800',
        text: "Pool manuale aperto. Completa l'abbinamento dal popup.",
      }
    case 'manual-pairing-created':
      return {
        className: 'border-emerald-200 bg-emerald-50 text-emerald-800',
        text: 'Abbinamento manuale creato correttamente.',
      }
    case 'manual-bye-assigned':
      return {
        className: 'border-emerald-200 bg-emerald-50 text-emerald-800',
        text: 'BYE manuale assegnato correttamente.',
      }
    case 'manual-pairing-cancelled':
      return {
        className: 'border-amber-200 bg-amber-50 text-amber-800',
        text: 'Procedura di abbinamento manuale annullata.',
      }
    default:
      return null
  }
}

function formatTiebreaker(value: number) {
  if (value > 0) {
    return `+${value}`
  }

  return String(value)
}

function snapshotReasonLabel(reason: string) {
  switch (reason) {
    case 'BEFORE_CLOSE_TOURNAMENT':
      return 'Prima della chiusura torneo'
    case 'BEFORE_DROP_PLAYER':
      return 'Prima del drop giocatore'
    case 'BEFORE_MANUAL_PAIRING_CHANGE':
      return 'Prima di una modifica manuale agli abbinamenti'
    case 'BEFORE_REOPEN_TOURNAMENT':
      return 'Prima della riapertura torneo'
    case 'BEFORE_RESTORE_PLAYER':
      return 'Prima del ripristino di un giocatore'
    case 'BEFORE_ROUND_START':
      return 'Prima della generazione del round'
    case 'BEFORE_UPDATE_MATCH_RESULT':
      return 'Prima di una modifica risultato'
    default:
      return reason
  }
}

export default async function TournamentDetailPage({
  params,
  searchParams,
}: {
  params: { id: string }
  searchParams?: {
    round?: string
    tab?: string
    view?: string
    status?: string
    manualPairing?: string
    sourceMatchId?: string
  }
}) {
  const t = await prisma.tournament.findUnique({
    where: { id: params.id },
    include: {
      playoffSeeds: { orderBy: { seed: 'asc' } },
      playoffMatches: { orderBy: [{ stage: 'asc' }, { tableNumber: 'asc' }] },
      enrollments: { include: { player: true } },
      matches: {
        include: { player1: true, player2: true },
        orderBy: [
          { roundNumber: 'asc' },
          { tableNumber: 'asc' },
          { id: 'asc' },
        ],
      },
      snapshots: {
        orderBy: { createdAt: 'desc' },
        take: 8,
      },
      standings: {
        include: { player: true },
        orderBy: [{ roundNumber: 'desc' }, { rank: 'asc' }, { id: 'asc' }],
      },
    },
  })

  if (!t) return <div>Torneo non trovato</div>

  const allPlayers = await prisma.player.findMany({
    orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
  })
  const enrolledPlayerIds = t.enrollments.map(
    (enrollment) => enrollment.playerId,
  )
  const availablePlayers = allPlayers.filter(
    (player) => !enrolledPlayerIds.includes(player.id),
  )

  const availableRounds = Array.from(
    new Set(
      [
        ...t.matches.map((match) => match.roundNumber),
        ...t.standings.map((standing) => standing.roundNumber),
      ].filter((roundNumber) => roundNumber > 0),
    ),
  ).sort((left, right) => left - right)

  const requestedRound = Number.parseInt(searchParams?.round ?? '', 10)
  const statusMessage = tournamentStatusMessage(searchParams?.status)
  const fallbackRound =
    t.currentRound > 0 ? t.currentRound : (availableRounds.at(-1) ?? 0)
  const selectedRound = availableRounds.includes(requestedRound)
    ? requestedRound
    : fallbackRound
  const currentRoundMatches = t.matches.filter(
    (match) => match.roundNumber === t.currentRound,
  )
  const selectedRoundMatches = t.matches.filter(
    (match) => match.roundNumber === selectedRound,
  )
  const currentRoundFinalized =
    t.currentRound > 0 &&
    t.standings.some((standing) => standing.roundNumber === t.currentRound)
  const isViewingCurrentRound = selectedRound === t.currentRound
  const displayStandingsRound =
    [...availableRounds].reverse().find((round) => {
      const matches = t.matches.filter((match) => match.roundNumber === round)
      return (
        round <= selectedRound &&
        matches.length > 0 &&
        matches.every((match) => match.result !== MATCH_RESULT.PENDING)
      )
    }) ?? 0
  const playersById = new Map(
    t.enrollments.map((enrollment) => [enrollment.playerId, enrollment.player]),
  )
  const displayStandings =
    displayStandingsRound > 0
      ? calculateStandings(
          t.enrollments.map((enrollment) => enrollment.playerId),
          t.matches.filter(
            (match) => match.roundNumber <= displayStandingsRound,
          ),
        ).flatMap((standing, index) => {
          const player = playersById.get(standing.playerId)

          if (!player) {
            return []
          }

          return [
            {
              ...standing,
              id: `${displayStandingsRound}-${standing.playerId}`,
              rank: index + 1,
              player,
            },
          ]
        })
      : []

  const editable =
    t.progress === TOURN_PROGRESS.ACTIVE &&
    isViewingCurrentRound &&
    t.currentRound > 0 &&
    !currentRoundFinalized
  const complete =
    currentRoundMatches.length > 0 &&
    currentRoundMatches.every((match) => match.result !== MATCH_RESULT.PENDING)
  const canAdvance =
    t.progress === TOURN_PROGRESS.ACTIVE &&
    t.currentRound < t.roundCount &&
    (t.currentRound === 0 ? t.enrollments.some((e) => !e.dropped) : complete) &&
    isViewingCurrentRound
  const playersTab = searchParams?.tab === 'players'
  const baseHref = `/tournaments/${t.id}?round=${selectedRound}`
  const roundStatuses: Record<string, string> = {
    'match-updated': 'Risultato salvato e classifiche aggiornate.',
    'round-incomplete': 'Inserisci tutti i risultati prima di continuare.',
    'round-stale':
      'Il round è stato modificato in un’altra finestra. Controlla la situazione aggiornata.',
    'round-advanced': 'Abbinamenti del nuovo round generati.',
    'tournament-closed': 'Torneo chiuso correttamente.',
  }
  const statusText =
    roundStatuses[searchParams?.status ?? ''] ??
    (searchParams?.status === 'manual-pairing-stale'
      ? 'Il torneo è stato modificato in un’altra finestra. Riapri gli abbinamenti manuali e riprova.'
      : searchParams?.status === 'manual-pairing-invalid'
        ? 'Gli abbinamenti proposti non sono validi. Controlla i giocatori selezionati.'
        : searchParams?.status === 'manual-pairings-saved'
          ? 'Abbinamenti manuali salvati.'
          : statusMessage?.text)
  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-start justify-between gap-4 border-b pb-4">
        <div>
          <h1 className="text-3xl font-bold">{t.name}</h1>
          <p className="mt-1 text-sm text-slate-600">
            {t.type} · {t.format} · Round {t.currentRound} di {t.roundCount} ·{' '}
            {t.progress === TOURN_PROGRESS.FINISHED
              ? 'Torneo chiuso'
              : 'Torneo attivo'}
          </p>
        </div>
        <details className="relative">
          <summary className="cursor-pointer rounded border bg-white px-4 py-2 text-sm">
            Altre azioni
          </summary>
          <div className="absolute right-0 z-20 mt-2 w-72 space-y-3 rounded border bg-white p-4 shadow-lg">
            {t.snapshots.length > 0 && (
              <form action={restoreLatestCheckpoint.bind(null, t.id)}>
                <button className="text-sm underline">
                  Annulla ultima azione
                </button>
              </form>
            )}
            {t.currentRound > 0 && (
              <form action={undoLastRound.bind(null, t.id)}>
                <ConfirmSubmitButton
                  confirmMessage="Annullare l'ultimo round e ripristinare la situazione precedente?"
                  className="text-sm underline"
                >
                  Annulla ultimo round
                </ConfirmSubmitButton>
              </form>
            )}
            <form action={deleteTournament.bind(null, t.id)}>
              <ConfirmSubmitButton
                confirmMessage={`Eliminare il torneo ${t.name} e tutti i suoi dati?`}
                className="text-sm text-red-700 underline"
              >
                Elimina torneo
              </ConfirmSubmitButton>
            </form>
            <p className="border-t pt-2 text-xs text-slate-600">
              Checkpoint recenti
            </p>
            {t.snapshots.length ? (
              t.snapshots.map((snapshot) => (
                <p key={snapshot.id} className="text-xs text-slate-600">
                  {snapshotReasonLabel(snapshot.reason)} ·{' '}
                  {snapshot.createdAt.toLocaleString('it-IT')}
                </p>
              ))
            ) : (
              <p className="text-xs">Nessun checkpoint.</p>
            )}
          </div>
        </details>
      </header>
      {t.type === 'SWISS' && <PlayoffPanel tournament={t} />}
      <nav aria-label="Schede torneo" className="flex gap-1 border-b">
        <Link
          aria-current={playersTab ? 'page' : undefined}
          className={`px-5 py-3 text-sm font-semibold ${playersTab ? 'border-b-2 border-indigo-600 text-indigo-700' : 'text-slate-600'}`}
          href={`${baseHref}&tab=players`}
        >
          Iscritti ({t.enrollments.length})
        </Link>
        <Link
          aria-current={!playersTab ? 'page' : undefined}
          className={`px-5 py-3 text-sm font-semibold ${!playersTab ? 'border-b-2 border-indigo-600 text-indigo-700' : 'text-slate-600'}`}
          href={baseHref}
        >
          Torneo
        </Link>
      </nav>
      {statusText && (
        <p
          role="status"
          className="rounded border bg-slate-50 px-4 py-3 text-sm"
        >
          {statusText}
        </p>
      )}
      {playersTab ? (
        <div className="space-y-4">
          <h2 className="border-b pb-2 text-xl font-bold">
            Iscritti ({t.enrollments.length})
          </h2>
          <p>Turni previsti: {t.currentRound === 0 && t.roundCountMode === 'AUTO' ? automaticRounds(t.enrollments.filter(e => !e.dropped).length) : t.roundCount} ({t.roundCountMode === 'AUTO' ? 'automatici' : 'personalizzati'})</p>
          {t.type === 'SWISS' && t.currentRound === 0 && t.progress === 'ACTIVE' && <form action={configureRounds} className="flex flex-wrap items-center gap-2">
            <input type="hidden" name="tournamentId" value={t.id}/>
            <select aria-label="Modalità turni" name="roundCountMode" defaultValue={t.roundCountMode} className="rounded border p-2"><option value="AUTO">Automatici</option><option value="MANUAL">Personalizzati</option></select>
            <input aria-label="Numero turni personalizzato" name="roundCount" type="number" min="1" required defaultValue={t.roundCount} className="w-20 rounded border p-2"/>
            <button className="rounded border p-2">Imposta turni</button>
          </form>}

          {t.progress === TOURN_PROGRESS.ACTIVE && t.currentRound === 0 && (
            <div className="space-y-3 rounded border border-gray-200 bg-white p-4">
              <div>
                <h3 className="font-semibold text-gray-900">
                  Iscrivi giocatore esistente
                </h3>
                <p className="text-sm text-gray-500">
                  Seleziona un giocatore già presente nell&apos;anagrafica e
                  aggiungilo al torneo.
                </p>
              </div>

              <form action={enrollPlayer} className="flex gap-2">
                <input type="hidden" name="tournamentId" value={t.id} />
                <PlayerPicker players={availablePlayers} />
                <button
                  disabled={availablePlayers.length === 0}
                  className="rounded bg-indigo-600 px-3 py-2 text-sm text-white disabled:cursor-not-allowed disabled:bg-indigo-300"
                >
                  Iscrivi
                </button>
              </form>

              <div className="border-t pt-3">
                <h3 className="font-semibold text-gray-900">
                  Crea e iscrivi nuovo giocatore
                </h3>
                <p className="text-sm text-gray-500">
                  Inserisci i dati anagrafici per aggiungere subito un nuovo
                  giocatore al torneo.
                </p>
              </div>

              <form
                action={createAndEnrollPlayer}
                className="grid grid-cols-1 gap-2 md:grid-cols-4"
              >
                <input type="hidden" name="tournamentId" value={t.id} />
                <input
                  type="text"
                  name="firstName"
                  required
                  placeholder="Nome"
                  className="rounded border p-2 text-sm"
                />
                <input
                  type="text"
                  name="lastName"
                  required
                  placeholder="Cognome"
                  className="rounded border p-2 text-sm"
                />
                <input
                  type="text"
                  name="udeId"
                  placeholder="UDE ID"
                  className="rounded border p-2 text-sm"
                />
                <button className="rounded bg-emerald-600 px-3 py-2 text-sm text-white hover:bg-emerald-700">
                  Crea e Iscrivi
                </button>
              </form>
            </div>
          )}
          <ul className="max-h-[500px] divide-y overflow-auto rounded border bg-white">
            {t.enrollments.map((enrollment) => (
              <li
                key={enrollment.id}
                className="flex items-center justify-between gap-3 p-3"
              >
                <div>
                  <span
                    className={
                      enrollment.dropped ? 'text-gray-400 line-through' : ''
                    }
                  >
                    {enrollment.player.lastName} {enrollment.player.firstName}
                  </span>
                  {enrollment.dropped && (
                    <p className="text-xs text-gray-500">
                      Drop registrato al round {enrollment.droppedRound ?? '-'}
                    </p>
                  )}
                </div>

                {t.progress === TOURN_PROGRESS.ACTIVE &&
                t.currentRound === 0 ? (
                  <form
                    action={removeEnrollment.bind(
                      null,
                      enrollment.playerId,
                      t.id,
                    )}
                  >
                    <button
                      type="submit"
                      className="text-xs text-red-600 hover:underline"
                    >
                      Rimuovi
                    </button>
                  </form>
                ) : t.progress === TOURN_PROGRESS.ACTIVE ? (
                  enrollment.dropped ? (
                    <form
                      action={restorePlayer.bind(
                        null,
                        enrollment.playerId,
                        t.id,
                      )}
                    >
                      <button
                        type="submit"
                        className="text-xs text-emerald-700 hover:underline"
                      >
                        Ripristina
                      </button>
                    </form>
                  ) : (
                    <form
                      action={dropPlayer.bind(null, enrollment.playerId, t.id)}
                    >
                      <button
                        type="submit"
                        className="text-xs text-red-600 hover:underline"
                      >
                        Drop
                      </button>
                    </form>
                  )
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <TournamentWorkspace
          key={`${selectedRound}-${searchParams?.view ?? 'pairings'}-${searchParams?.status === 'manual-pairings-saved' ? 'saved' : 'default'}`}
          id={t.id}
          currentRound={t.currentRound}
          roundCount={t.roundCount}
          selectedRound={selectedRound}
          matches={selectedRoundMatches}
          players={t.enrollments.map((e) => ({
            id: e.playerId,
            name: `${e.player.lastName} ${e.player.firstName}`,
            dropped: e.dropped,
          }))}
          standings={displayStandings}
          standingsRound={displayStandingsRound}
          editable={editable}
          currentRoundFinalized={currentRoundFinalized}
          resultsEditable={t.progress === TOURN_PROGRESS.ACTIVE && t.playoffSeeds.length === 0}
          active={t.progress === TOURN_PROGRESS.ACTIVE}
          canAdvance={canAdvance}
          baseline={manualPairingFingerprint(currentRoundMatches, {
            progress: t.progress,
            currentRound: t.currentRound,
            enrollments: t.enrollments,
          })}
          initialView={searchParams?.view ?? 'pairings'}
          extraActions={
            editable && (
              <form action={repairCurrentRound.bind(null, t.id)}>
                <ConfirmSubmitButton
                  confirmMessage="Rigenerare gli abbinamenti? Le modifiche del round corrente saranno annullate."
                  className="rounded border px-3 py-2 text-sm"
                >
                  Rigenera abbinamenti
                </ConfirmSubmitButton>
              </form>
            )
          }
          footerActions={
            t.progress === TOURN_PROGRESS.ACTIVE ? (
              <form action={closeTournament.bind(null, t.id)}>
                <ConfirmSubmitButton
                  confirmMessage="Chiudere il torneo?"
                  disabled={t.currentRound > 0 && !complete}
                  className="rounded bg-slate-800 px-4 py-2 text-sm text-white disabled:opacity-40"
                >
                  Chiudi Torneo
                </ConfirmSubmitButton>
              </form>
            ) : (
              <form action={reopenTournament.bind(null, t.id)}>
                <button className="rounded border px-4 py-2 text-sm">
                  Riapri Torneo
                </button>
              </form>
            )
          }
        />
      )}
    </div>
  )
}
