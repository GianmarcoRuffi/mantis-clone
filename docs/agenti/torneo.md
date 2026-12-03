# Torneo locale

La pagina di dettaglio collega i componenti alle server action. Per seguire un comando, cerca il nome dell’azione in [actions.ts](../../src/lib/actions.ts) e nel componente che la invoca. Per lo stato persistente controlla i modelli `Tournament`, `Match`, `Standing` e `PlayoffMatch` nello [schema Prisma](../../prisma/schema.prisma).

| Modifica | Punto di ingresso | Verifica da `mantis-clone/` |
|---|---|---|
| Punti e spareggi Swiss | [standings.ts](../../src/lib/standings.ts) | `npm run test:standings` |
| Abbinamenti automatici o manuali | [swiss-pairing.ts](../../src/lib/swiss-pairing.ts), [manual-pairing.ts](../../src/lib/manual-pairing.ts) | `npm run test:rules`. Per la parità col sorteggio originale vedi la [verifica decompilata](../LEGACY-DECOMPILATION.md#verifica-riproducibile) |
| Annullamento, riapertura o recupero round | Cerca l’azione in `actions.ts`, poi segui [tournament-snapshots.ts](../../src/lib/tournament-snapshots.ts) | Riproduci modifica e ripristino su `npm run dev:test` con database di prova preparato |
| Metadati evento | [tournament-metadata.ts](../../src/lib/tournament-metadata.ts), [TournamentMetadataFields](../../src/components/tournament-metadata-fields.tsx), `updateTournamentMetadata` in [actions.ts](../../src/lib/actions.ts) | `node --import tsx --test tests/tournament-metadata.test.ts`; le migrazioni SQLite e PostgreSQL aggiungono campi nullable |
| Top 8 | Cerca `generateTop8` e `savePlayoffResult` in `actions.ts` | `npm run test:rules` |
| PDF di roster, abbinamenti e classifica | [Endpoint PDF](../../src/app/tournaments/%5Bid%5D/pdf/route.ts), [impaginazione roster](../../src/lib/tournament-roster-pdf.ts), [impaginazione comune](../../src/lib/tournament-pdf.ts) | Il roster è scaricabile dalla scheda Iscritti; abbinamenti e classifica dal workspace. I playoff hanno un PDF per fase |
| Timer torneo | [Avvio timer](../../src/components/tournament-timer-launcher.tsx), [pagina grande](../../src/app/timer/page.tsx), [countdown](../../src/components/countdown-timer.tsx) | `node --import tsx --test tests/tournament-timer.test.ts`; il Play apre la vista dedicata e il suono scatta allo zero |
| Turni automatici | [Controllo condiviso](../../src/components/tournament-round-count-control.tsx) | In modalità `AUTO` il numero personalizzato resta disabilitato e viene inviato tramite campo nascosto; in `MANUAL` il campo diventa modificabile |

I playoff hanno incontri propri e conservano la classifica Swiss. La chiusura del torneo finalizza i risultati locali. I comandi di chiusura e riapertura sono nella [barra dei PDF del torneo](../../src/app/tournaments/%5Bid%5D/page.tsx). Per l’invio dopo la chiusura consulta la [scheda rating](rating.md).

La regressione UI completa è `npm run test:frontend`. Il gate Windows 10/11 ripete
anche un flusso sintetico nella WebView2 installata: iscrizione, abbinamento e
risultato, chiusura e pubblicazione verso un mock loopback, oltre alla scadenza del
timer (senza asserzioni sulla riproduzione audio). Nessun dato del torneo di prova
o token reale viene usato.

Con il campo UDE vuoto, sia `createPlayer` sia `createAndEnrollPlayer` passano `NULL` a SQLite. I trigger nella [migrazione degli ID temporanei](../../prisma/migrations/20261118170000_random_circuit_ude_ids/migration.sql) estraggono un codice casuale nel formato del circuito e verificano che sia libero durante la scrittura. [ude-id.ts](../../src/lib/ude-id.ts) riconosce anche il formato locale precedente per modifica e importazione.

In produzione il gestionale usa PostgreSQL con sessioni dello staff. La
migrazione cloud in `prisma/postgres/migrations` assegna i codici temporanei.
La procedura di rilascio e backup è nel [README](../../README.md#gestionale-online).

Nell’eliminazione singola il numero di turni dipende dagli iscritti. Il primo turno sorteggia i partecipanti e assegna i BYE necessari. I successivi abbinano i vincitori dei tavoli adiacenti. Per correggere un turno precedente annullare prima i turni successivi. La generazione e i casi con tabellone incompleto sono verificati in [tournament-rules.test.ts](../../tests/tournament-rules.test.ts). Un invio rating pendente blocca anche annullamento e recupero del round.
