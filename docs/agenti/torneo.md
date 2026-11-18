# Torneo locale

La pagina di dettaglio collega i componenti alle server action. Per seguire un comando, cerca il nome dell’azione in [actions.ts](../../src/lib/actions.ts) e nel componente che la invoca. Per lo stato persistente controlla i modelli `Tournament`, `Match`, `Standing` e `PlayoffMatch` nello [schema Prisma](../../prisma/schema.prisma).

| Modifica | Punto di ingresso | Verifica da `mantis-clone/` |
|---|---|---|
| Punti e spareggi Swiss | [standings.ts](../../src/lib/standings.ts) | `npm run test:standings` |
| Abbinamenti automatici o manuali | [swiss-pairing.ts](../../src/lib/swiss-pairing.ts), [manual-pairing.ts](../../src/lib/manual-pairing.ts) | `npm run test:rules`. Per la parità col sorteggio originale vedi la [verifica decompilata](../LEGACY-DECOMPILATION.md#verifica-riproducibile) |
| Annullamento, riapertura o recupero round | Cerca l’azione in `actions.ts`, poi segui [tournament-snapshots.ts](../../src/lib/tournament-snapshots.ts) | Riproduci modifica e ripristino su `npm run dev:test` con database di prova preparato |
| Top 8 | Cerca `generateTop8` e `savePlayoffResult` in `actions.ts` | `npm run test:rules` |

I playoff hanno incontri propri e conservano la classifica Swiss. La chiusura del torneo finalizza i risultati locali. Per modifiche al comportamento successivo alla chiusura consulta anche la [scheda rating](rating.md).

Con il campo UDE vuoto, sia `createPlayer` sia `createAndEnrollPlayer` passano `NULL` a SQLite. I trigger nella [migrazione degli ID temporanei](../../prisma/migrations/20261118160000_letter_first_temporary_ude_ids/migration.sql) assegnano il codice e avanzano la sequenza nella stessa scrittura. [ude-id.ts](../../src/lib/ude-id.ts) riconosce i formati locali nuovi e precedenti per modifica e importazione.
