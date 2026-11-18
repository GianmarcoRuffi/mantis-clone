# Classifica generale

**Percorso di un invio.** Il pulsante del torneo chiuso chiama [publishRating](../../src/lib/publish-rating.ts). L’azione prepara il contenuto, lo salva in `ratingPending` e invia `POST /tournaments`. Un retry riusa quel contenuto. Il [Worker](../../rating-service/worker.mjs) verifica organizzatore e revisione, applica il torneo in transazione e restituisce la ricevuta. Una rettifica o un torneo tardivo richiedono il ricalcolo in ordine di gioco.

**Dove modificare.** [rating.ts](../../src/lib/rating.ts) contiene categorie, formula e selezione degli incontri. Il rating iniziale è 2500. Swiss e Top 8 contribuiscono al rating del circuito. BYE e sconfitte tecniche senza avversario valgono zero. Il Worker assegna ai giocatori senza ID ufficiale un codice casuale con quattro cifre, una lettera e altre quattro cifre. Gli UUID precedenti restano validi per collegare un giocatore esistente. Per la consultazione pubblica segui `GET /ratings` e la [pagina pubblica](../../rating-service/page.mjs).

**Verifica mirata.** Da `mantis-clone/`, esegui `node --import tsx --test tests/rating.test.ts` per le regole. Usa `npm run test:rating` per servizio, identità, retry e browser. Il test della pagina pubblica copre anche ricerca, navigazione, stati vuoti ed errore di rete a 320 px. Il README descrive il collaudo su un emulatore dedicato.

**Hosting e accessi.** Il binding `LEAGUE` e le migrazioni cloud sono in [wrangler.toml](../../rating-service/wrangler.toml). Prisma gestisce il database locale. URL pubblico, configurazione degli organizzatori e gestione del segreto sono nella [procedura operativa](../../README.md#classifica-generale). Usa fixture sintetiche per gli invii di prova.
