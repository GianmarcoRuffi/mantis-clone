'use server'
import { tournamentDate } from './tournament-date'
import { requireStaff } from './access'
import { prisma } from './db'
import { tiers, ratingMatches } from './rating'
import { redirect } from 'next/navigation'
import { TEMPORARY_UDE_CONFLICT } from './ude-id'
import { toRatingPlayerPayload } from './player-profile'
import { getRatingToken, saveRatingToken } from './rating-config'

export async function publishRating(id: string, form: FormData) {
  await requireStaff()
  let message = 'Risultati pubblicati.'
  let tokenRejected = false
  let status = 'rating-success'
  try {
    const url = process.env.RATING_SERVICE_URL
    const token = await getRatingToken()
    if (!url) throw Error('Configurare l’URL della classifica.')
    if (!token) throw Error('Configurare il token della classifica.')
    const body = await prisma.$transaction(async (tx) => {
      const t = await tx.tournament.findUniqueOrThrow({
        where: { id },
        include: {
          enrollments: {
            include: { player: true },
            orderBy: { playerId: 'asc' },
          },
          matches: {
            orderBy: [
              { roundNumber: 'asc' },
              { tableNumber: 'asc' },
              { id: 'asc' },
            ],
          },
          playoffMatches: {
            orderBy: [{ stage: 'asc' }, { tableNumber: 'asc' }],
          },
        },
      })
      if (t.gameId !== 1 || t.progress !== 'FINISHED')
        throw Error('Chiudere prima il torneo Yu-Gi-Oh!.')
      if (t.ratingPending) {
        if (t.ratingConflict === null) return t.ratingPending
        if (form.get('confirmedRevision') !== String(t.ratingConflict))
          throw Error('Confermare la revisione online prima di ripubblicare.')
        const data = JSON.stringify({ ...JSON.parse(t.ratingPending), base: t.ratingConflict })
        await tx.tournament.update({ where: { id }, data: { ratingPending: data, ratingConflict: null } })
        return data
      }
      const submittedTier = form.get('tier')
      const tier = t.ratingTier?.trim() || (typeof submittedTier === 'string' ? submittedTier.trim() : '')
      if (!Object.hasOwn(tiers, tier) || !t.enrollments.length)
        throw Error('Verificare categoria e iscritti.')
      const date = tournamentDate(String(form.get('date')))
      const players = t.enrollments.map(({ player }) => toRatingPlayerPayload(player))
      const matches = ratingMatches(t.matches, t.playoffMatches)
      const payload = {
        version: 1,
        id,
        tier,
        date: date.toISOString().slice(0, 10),
        players,
        matches,
        base: t.ratingRevision,
      }
      if (t.ratingReceipt) {
        const receipt = JSON.parse(t.ratingReceipt)
        receipt.date = receipt.date.slice(0, 10)
        receipt.base = t.ratingRevision
        if (JSON.stringify(receipt) === JSON.stringify(payload)) return null
      }
      const data = JSON.stringify(payload)
      await tx.tournament.update({
        where: { id },
        data: { ratingTier: tier, date, ratingPending: data },
      })
      return data
    })
    if (body) {
      let res: Response
      try {
        res = await fetch(new URL('/tournaments', url), {
          method: 'POST',
          headers: {
            Authorization: 'Bearer ' + token,
            'Content-Type': 'application/json',
          },
          body,
          signal: AbortSignal.timeout(20000),
        })
      } catch {
        throw Error('Errore di trasmissione verso la classifica.')
      }
      if (res.status === 409) {
        const { revision } = await res.json()
        if (
          Number.isSafeInteger(revision) &&
          revision >= 0 && revision !== JSON.parse(body).base
        ) {
          await prisma.tournament.updateMany({
            where: { id, ratingPending: body },
            data: {
              ratingConflict: revision,
            },
          })
        }
        throw Error(
          'La versione online è cambiata. Verificare i risultati prima di confermare una rettifica.',
        )
      }
      if (!res.ok) {
        if ([401, 403].includes(res.status)) {
          tokenRejected = true
          throw Error('Token della classifica non accettato.')
        }
        if (res.status === 422)
          await prisma.tournament.updateMany({
            where: { id, ratingPending: body },
            data: { ratingPending: null, ratingConflict: null },
          })
        const responseText = res.status === 422 ? await res.text() : ''
        if (res.status === 422 && responseText === TEMPORARY_UDE_CONFLICT)
          throw Error('Un UDE temporaneo è già in uso nella classifica. Verifica l’identità del giocatore o assegna un nuovo codice lasciando vuoto il suo campo UDE.')
        throw Error(
          'Invio rifiutato (' +
            res.status +
            '). Verificare dati e credenziali.',
        )
      }
      const { revision } = await res.json()
      if (revision !== JSON.parse(body).base + 1)
        throw Error('Ricevuta non valida.')
      await prisma.tournament.updateMany({
        where: { id, ratingPending: body },
        data: {
          ratingReceipt: body,
          ratingConflict: null,
          ratingRevision: revision,
          ratingPending: null,
        },
      })
    }
  } catch (e) {
    message = e instanceof Error ? e.message : 'Invio non riuscito'
    if (tokenRejected) {
      status = 'rating-token-rejected'
    } else if (message.includes('Errore di trasmissione') || message.includes('Invio rifiutato') || message.includes('Ricevuta non valida')) {
      status = 'rating-transmission-error'
    } else if (message.includes('versione online')) {
      status = 'rating-conflict'
    } else {
      status = 'rating-payload-error'
    }
  }
  redirect('/tournaments/' + id + '?status=' + status)
}

export async function saveRatingTokenAction(token: string) {
  await requireStaff()
  const normalizedToken = token.trim()
  if (!normalizedToken) {
    return { ok: false as const, message: 'Inserire un token valido.' }
  }
  if (normalizedToken.length > 512) {
    return { ok: false as const, message: 'Il token supera la lunghezza massima consentita.' }
  }
  if (process.env.VERCEL) {
    return {
      ok: false as const,
      message: 'Il token deve essere configurato dall’amministratore del server.',
    }
  }

  try {
    await saveRatingToken(normalizedToken)
    return { ok: true as const }
  } catch {
    return {
      ok: false as const,
      message: 'Impossibile salvare il token. Verificare i permessi della cartella di configurazione.',
    }
  }
}
