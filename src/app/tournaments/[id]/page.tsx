import { requireStaff } from '@/lib/access'
import { publishRating } from '@/lib/publish-rating'
import { getRatingToken } from '@/lib/rating-config'
import { randomUUID } from 'node:crypto'
import Link from 'next/link'
import { automaticRounds, eliminationEntrants, eliminationRounds } from '@/lib/tournament-rules'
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
  recoverUndoneRound,
  removeEnrollment,
  reopenTournament,
  restoreLatestCheckpoint,
  restorePlayer,
  updateTournamentMetadata,
  undoLastRound,
} from '@/lib/actions'
import { MATCH_RESULT, TOURN_PROGRESS } from '@/lib/constants'
import { calculateStandings } from '@/lib/standings'
import { PlayerPicker } from '@/components/player-picker'
import { ScrollRegion } from '@/components/scroll-region'
import { StatusToast } from '@/components/status-toast'
import { ConfirmSubmitButton } from '@/components/confirm-submit-button'
import { TournamentWorkspace } from '@/components/tournament-workspace'
import { TournamentRatingFields } from '@/components/tournament-rating-fields'
import { manualPairingFingerprint } from '@/lib/manual-pairing'
import { INVALID_UDE_ID_MESSAGE, OFFICIAL_UDE_ID_PATTERN, OPTIONAL_UDE_ID_HINT } from '@/lib/ude-id'
import { PlayerProfileFields } from '@/components/player-profile-fields'
import { TournamentMetadataFields } from '@/components/tournament-metadata-fields'
import { TournamentTimerLauncher } from '@/components/tournament-timer-launcher'
import { RatingTokenDialog } from '@/components/rating-token-dialog'
import { TournamentRoundCountControl } from '@/components/tournament-round-count-control'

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
    case 'enrollment-closed':
      return { text: 'Le iscrizioni al torneo sono chiuse.' }
    case 'late-enrollment-closed':
      return {
        className: 'border-amber-200 bg-amber-50 text-amber-800',
        text: 'Iscrizione rifiutata: nelle gare Swiss è consentita solo dopo un turno completato e prima della generazione del successivo.',
      }
    case 'invalid-ude-id':
      return { text: INVALID_UDE_ID_MESSAGE }
    case 'invalid-player-profile':
      return { text: 'Verifica la data di nascita e i dati anagrafici selezionati.' }
    case 'invalid-tournament-metadata':
      return { text: "Controlla la località, l'organizzatore e l'elenco degli arbitri." }
    case 'tournament-metadata-updated':
      return {
        className: 'border-emerald-200 bg-emerald-50 text-emerald-800',
        text: 'Dati dell’evento aggiornati.',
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
        className: 'border-mantis-200 bg-mantis-50 text-mantis-800',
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
  params: paramsPromise,
  searchParams: searchParamsPromise,
}: {
  params: Promise<{ id: string }>
  searchParams?: Promise<{
    round?: string
    tab?: string
    view?: string
    status?: string
    manualPairing?: string
    sourceMatchId?: string
  }>
}) {
  const params = await paramsPromise
  const searchParams = await searchParamsPromise
  await requireStaff()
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
      roundRecovery: { select: { id: true } },
      snapshots: {
        orderBy: { sequence: 'desc' },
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

  const frozen = t.playoffSeeds.length > 0
  const latest = t.snapshots[0]
  const canUndo = latest && (!frozen || ['BEFORE_PLAYOFF_RESULT', 'BEFORE_PLAYOFF_ADVANCE', 'BEFORE_CLOSE_TOURNAMENT', 'BEFORE_REOPEN_TOURNAMENT'].includes(latest.reason))
  const editable =
    !frozen &&
    t.progress === TOURN_PROGRESS.ACTIVE &&
    isViewingCurrentRound &&
    t.currentRound > 0 &&
    !currentRoundFinalized
  const complete =
    currentRoundMatches.length > 0 &&
    currentRoundMatches.every((match) => match.result !== MATCH_RESULT.PENDING)
  const elimination = t.type === 'SINGLE_ELIM'
  const remaining = elimination ? eliminationEntrants(t).length : 0
  const plannedRounds = t.currentRound === 0 && elimination ? eliminationRounds(remaining) : t.roundCount
  const canAdvance =
    t.progress === TOURN_PROGRESS.ACTIVE &&
    (elimination ? remaining >= 2 : t.currentRound < t.roundCount) &&
    (t.currentRound === 0 ? t.enrollments.some((e) => !e.dropped) : complete) &&
    isViewingCurrentRound
  const active = t.progress === TOURN_PROGRESS.ACTIVE
  const canPublish =
    t.gameId === 1 &&
    t.progress === TOURN_PROGRESS.FINISHED &&
    t.enrollments.length > 0
  const ratingTokenConfigured = canPublish ? Boolean(await getRatingToken()) : false
  const playersTab = searchParams?.tab === 'players'
  const isStandings = !playersTab && searchParams?.view === 'standings'
  const baseHref = `/tournaments/${t.id}?round=${selectedRound}`
  const roundStatuses: Record<string, string> = {
    'match-updated': 'Risultato salvato e classifiche aggiornate.',
    'round-incomplete': 'Inserisci tutti i risultati prima di continuare.',
    'round-stale':
      'Il round è stato modificato in un’altra finestra. Controlla la situazione aggiornata.',
    'round-advanced': 'Abbinamenti del nuovo round generati.',
    'round-repaired': 'Abbinamenti generati: è stato necessario ripetere un avversario o un BYE. Controlla i tavoli.',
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
    <div className="tournament-detail space-y-3">
      <header className="flex flex-wrap items-start justify-between gap-3 border-b pb-3">
        <div>
          <h1 className="text-2xl font-bold">{t.name}</h1>
          <p className="mt-1 text-sm text-slate-600">
            {t.type} · {t.format} · Round {t.currentRound} di {plannedRounds} ·{' '}
            {t.progress === TOURN_PROGRESS.FINISHED
              ? 'Torneo chiuso'
              : 'Torneo attivo'}
          </p>
        </div>
        <details className="relative">
          <summary className="cursor-pointer rounded border bg-white px-3 py-1.5 text-sm">
            Altre azioni
          </summary>
          <div className="absolute right-0 z-20 mt-2 max-h-[60dvh] w-72 max-w-[calc(100vw-2rem)] space-y-3 overflow-auto rounded border bg-white p-4 shadow-lg">
            {canUndo && !t.ratingPending && (
              <form action={restoreLatestCheckpoint.bind(null, t.id, latest.id)}>
                <button className="text-sm underline">
                  Annulla ultima azione
                </button>
              </form>
            )}
            {t.currentRound > 0 && !frozen && !t.ratingPending && (
              <form action={undoLastRound.bind(null, t.id, t.currentRound, latest?.id ?? null)}>
                <ConfirmSubmitButton
                  confirmMessage="Annullare l'ultimo round e ripristinare la situazione precedente?"
                  className="text-sm underline"
                >
                  Annulla ultimo round
                </ConfirmSubmitButton>
              </form>
            )}
            {t.roundRecovery && !frozen && !t.ratingPending && (
              <form action={recoverUndoneRound.bind(null, t.id, t.roundRecovery.id)}>
                <button className="text-sm underline">Ripristina round annullato</button>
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
      <details className="rounded border border-gray-200 bg-white p-3">
        <summary className="cursor-pointer font-semibold text-gray-900">
          Dati dell&apos;evento
        </summary>
        <form
          action={updateTournamentMetadata.bind(null, t.id)}
          className="mt-3 space-y-3"
        >
          <TournamentMetadataFields
            metadata={{
              location: t.location,
              organizer: t.organizer,
              referees: t.referees,
            }}
          />
          <button className="rounded bg-mantis-700 px-4 py-2 text-sm font-medium text-white hover:bg-mantis-800">
            Salva dati evento
          </button>
        </form>
      </details>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b pb-2">
        <nav aria-label="Schede torneo" className="flex flex-wrap items-center gap-x-1 gap-y-2">
          <Link
            aria-current={playersTab ? 'page' : undefined}
            className={`px-3 py-2 text-sm font-semibold ${playersTab ? 'border-b-2 border-mantis-600 text-mantis-700' : 'text-slate-600'}`}
            href={`${baseHref}&tab=players`}
          >
            Iscritti ({t.enrollments.length})
          </Link>
          <Link
            aria-current={!playersTab && !isStandings ? 'page' : undefined}
            className={`px-3 py-2 text-sm font-semibold ${!playersTab && !isStandings ? 'border-b-2 border-mantis-600 text-mantis-700' : 'text-slate-600'}`}
            href={baseHref}
          >
            Torneo
          </Link>
          <Link
            className={`rounded border px-3 py-1.5 text-sm font-medium ${isStandings ? 'border-mantis-300 bg-mantis-50 text-mantis-700' : 'bg-white text-slate-700 hover:bg-slate-50'}`}
            href={`${baseHref}&view=${isStandings ? 'pairings' : 'standings'}`}
          >
            {isStandings ? 'Mostra abbinamenti' : 'Mostra classifica'}
          </Link>
        </nav>
        <div role="group" aria-label="Azioni torneo e PDF" className="flex min-w-0 flex-wrap items-center gap-2 lg:ml-auto">
          {selectedRoundMatches.length > 0 && <a className="rounded border bg-white px-3 py-1.5 text-sm" href={`/tournaments/${t.id}/pdf?type=pairings&round=${selectedRound}`}>Scarica abbinamenti PDF</a>}
          {displayStandingsRound > 0 && <a className="rounded border bg-white px-3 py-1.5 text-sm" href={`/tournaments/${t.id}/pdf?type=standings&round=${selectedRound}`}>Scarica classifica PDF</a>}
          <TournamentTimerLauncher tournamentId={t.id} tournamentName={t.name} />
          {canPublish && (
            <RatingTokenDialog
              formId="publish-tournament-rating"
              tokenConfigured={ratingTokenConfigured}
              serverManaged={Boolean(process.env.VERCEL)}
              initialError={searchParams?.status === 'rating-token-rejected'
                ? 'Token non accettato dalla classifica. Verificarlo o richiederne uno nuovo all’amministratore.'
                : undefined}
              confirmationMessage={t.ratingConflict != null
                ? `Confermare la pubblicazione sulla revisione online ${t.ratingConflict}?`
                : 'Confermare la pubblicazione dei risultati?'}
              label={t.ratingConflict != null ? 'Conferma riconciliazione' : t.ratingPending
                ? 'Riprova invio'
                : t.ratingReceipt && t.ratingRevision > 0
                  ? 'Modifica risultati classifica'
                  : t.ratingRevision
                    ? 'Invia rettifica alla classifica generale'
                    : 'Invia risultati torneo alla classifica generale'}
            />
          )}
          {active ? (
            <form action={closeTournament.bind(null, t.id)}>
              <ConfirmSubmitButton
                confirmMessage="Chiudere il torneo?"
                disabled={t.currentRound > 0 && !complete}
                className="rounded border border-slate-800 bg-slate-800 px-3 py-1.5 text-sm font-medium text-white enabled:hover:bg-slate-900 disabled:opacity-40"
              >
                Chiudi Torneo
              </ConfirmSubmitButton>
            </form>
          ) : (
            <form action={reopenTournament.bind(null, t.id)}>
              <button disabled={Boolean(t.ratingPending)} className="rounded border bg-white px-3 py-1.5 text-sm enabled:hover:bg-slate-50 disabled:opacity-40">
                Riapri Torneo
              </button>
            </form>
          )}
        </div>
      </div>
      {canPublish && (
        <form
          id="publish-tournament-rating"
          action={publishRating.bind(null, t.id)}
          className="space-y-2 rounded border p-3"
        >
          <h2>Classifica generale</h2>
          {t.ratingConflict != null && <>
            <p>Revisione locale {t.ratingRevision} · revisione online {t.ratingConflict}. Verifica i risultati prima di ripubblicare.</p>
            <input type="hidden" name="confirmedRevision" value={t.ratingConflict} />
          </>}
          {process.env.RATING_SERVICE_URL && (
            <a className="underline" href={process.env.RATING_SERVICE_URL}>
              Consulta la classifica
            </a>
          )}
          <p>
            {t.enrollments.length} iscritti ·{' '}
            {t.matches.filter((m) => m.player1Id && m.player2Id && !m.isBye)
              .length + t.playoffMatches.length}{' '}
            incontri · {t.matches.filter((m) => m.isBye).length} BYE
          </p>
          <fieldset className="min-w-0 space-y-3" disabled={Boolean(t.ratingPending)}>
            <TournamentRatingFields publication={{ tier: t.ratingTier, date: t.date }} />
          </fieldset>
          {t.ratingRevision > 0 && (
            <p>
              {t.ratingReceipt ? 'Ricevuta' : 'Classifica online'} · revisione{' '}
              {t.ratingRevision}
            </p>
          )}
          {searchParams?.status === 'rating-success' && (
            <p role="status" className="rounded bg-emerald-50 p-3 text-sm text-emerald-800">
              Risultati pubblicati con successo.
            </p>
          )}
          {searchParams?.status === 'rating-token-rejected' && (
            <p role="alert" className="rounded bg-red-50 p-3 text-sm text-red-800">
              Token non valido: verifica o sostituisci il token della classifica.
            </p>
          )}
          {searchParams?.status === 'rating-transmission-error' && (
            <p role="alert" className="rounded bg-red-50 p-3 text-sm text-red-800">
              Errore di trasmissione: risultati conservati e invio ripetibile.
            </p>
          )}
          {searchParams?.status === 'rating-payload-error' && (
            <p role="alert" className="rounded bg-amber-50 p-3 text-sm text-amber-800">
              Invio rifiutato: controlla categoria, dati e ricevuta prima di riprovare.
            </p>
          )}
          {searchParams?.status === 'rating-conflict' && (
            <p role="alert" className="rounded bg-amber-50 p-3 text-sm text-amber-800">
              Conflitto di revisione online: verifica i risultati prima della rettifica.
            </p>
          )}
        </form>
      )}
      {t.type === 'SWISS' && <PlayoffPanel tournament={t} />}
      {statusText && (
        <StatusToast
          key={randomUUID()}
          message={statusText}
          tone={[
            'round-incomplete', 'round-stale', 'round-repaired', 'manual-pairing-stale',
            'manual-pairing-invalid', 'player-already-enrolled', 'manual-pairing-cancelled',
            'invalid-ude-id', 'invalid-tournament-metadata', 'enrollment-closed',
          ].includes(searchParams?.status ?? '') ? 'warning' : 'success'}
        />
      )}
      {playersTab ? (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-2">
            <h2 className="text-lg font-bold">Iscritti ({t.enrollments.length})</h2>
            <a
              className="rounded border bg-white px-3 py-1.5 text-sm hover:bg-slate-50"
              href={`/tournaments/${t.id}/pdf?type=roster`}
            >
              Stampa elenco iscritti PDF
            </a>
          </div>
          <div className="grid items-start gap-4 lg:grid-cols-[330px_minmax(0,1fr)]">
          <div className="min-w-0 space-y-3">
          <p>Turni previsti: {!elimination && t.currentRound === 0 && t.roundCountMode === 'AUTO' ? automaticRounds(t.enrollments.filter(e => !e.dropped).length) : plannedRounds} ({elimination || t.roundCountMode === 'AUTO' ? 'automatici' : 'personalizzati'})</p>
          {t.type === 'SWISS' && t.currentRound === 0 && t.progress === 'ACTIVE' && <form action={configureRounds} className="flex flex-wrap items-center gap-2">
            <input type="hidden" name="tournamentId" value={t.id}/>
            <TournamentRoundCountControl
              initialMode={t.roundCountMode === 'MANUAL' ? 'MANUAL' : 'AUTO'}
              initialRoundCount={t.roundCount}
              compact
            />
            <button className="rounded border p-2">Imposta turni</button>
          </form>}

          {t.progress === TOURN_PROGRESS.ACTIVE && t.currentRound === 0 && (
            <div className="space-y-2 rounded border border-gray-200 bg-white p-3">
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
                  className="rounded bg-mantis-700 px-3 py-2 text-sm text-white disabled:cursor-not-allowed disabled:bg-mantis-300"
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
                className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-1"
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
                  placeholder="UDE / Konami ID"
                  aria-label="UDE / Konami ID (opzionale)"
                  aria-describedby="enroll-ude-id-hint"
                  inputMode="numeric"
                  pattern={OFFICIAL_UDE_ID_PATTERN}
                  className="rounded border p-2 text-sm"
                />
                <p id="enroll-ude-id-hint" className="text-sm text-gray-600">{OPTIONAL_UDE_ID_HINT}</p>
                <div className="sm:col-span-2 lg:col-span-1">
                  <PlayerProfileFields />
                </div>
                <button className="rounded bg-emerald-600 px-3 py-2 text-sm text-white hover:bg-emerald-700">
                  Crea e Iscrivi
                </button>
              </form>
            </div>
          )}
          </div>
          <ScrollRegion label="Iscritti" className="rounded border bg-white">
          <ul className="divide-y">
            {t.enrollments.map((enrollment) => (
              <li
                key={enrollment.id}
                className="flex items-center justify-between gap-3 px-3 py-2"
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
                ) : t.progress === TOURN_PROGRESS.ACTIVE && !frozen ? (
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
          </ScrollRegion>
          </div>
        </div>
      ) : (
        <TournamentWorkspace
          key={`${selectedRound}-${searchParams?.view ?? 'pairings'}-${searchParams?.status === 'manual-pairings-saved' ? 'saved' : 'default'}`}
          id={t.id}
          currentRound={t.currentRound}
          elimination={elimination}
          roundCount={plannedRounds}
          selectedRound={selectedRound}
          matches={selectedRoundMatches}
          players={t.enrollments.map((e) => ({
            id: e.playerId,
            firstName: e.player.firstName,
            lastName: e.player.lastName,
            name: `${e.player.lastName} ${e.player.firstName}`,
            dropped: e.dropped,
          }))}
          standings={displayStandings}
          standingsRound={displayStandingsRound}
          editable={editable}
          currentRoundFinalized={currentRoundFinalized}
          swissFrozen={frozen}
          resultsEditable={(!elimination || isViewingCurrentRound) && t.progress === TOURN_PROGRESS.ACTIVE && t.playoffSeeds.length === 0}
          active={active}
          canAdvance={canAdvance}
          baseline={manualPairingFingerprint(currentRoundMatches, {
            progress: t.progress,
            currentRound: t.currentRound,
            enrollments: t.enrollments,
          })}
          initialView={searchParams?.view ?? 'pairings'}
          extraActions={
            editable && (
              <form action={repairCurrentRound.bind(null, t.id, t.currentRound, latest?.id ?? null)}>
                <ConfirmSubmitButton
                  confirmMessage="Rigenerare gli abbinamenti? Le modifiche del round corrente saranno annullate."
                  className="rounded border px-3 py-1.5 text-sm"
                >
                  Rigenera abbinamenti
                </ConfirmSubmitButton>
              </form>
            )
          }
        />
      )}
    </div>
  )
}
