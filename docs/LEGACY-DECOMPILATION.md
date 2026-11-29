# Allineamento alle regole del Mantis originale

Aggiornato il 17 novembre 2026. Ambito: torneo individuale Swiss e disposizione della Top 8. I corpi dei metodi C# estratti vengono confrontati con le funzioni TypeScript reali; non si esegue l'EXE Windows.

## Provenienza

Il sorgente originale si trova nell'archivio locale separato `../mantis-old/Mantis/`;
non è incluso in questa repo e non serve alla build o al runtime dell'applicazione.

`Mantis.exe` contiene codice .NET leggibile, con nomi di classi e metodi conservati. ILSpyCmd `11.2.0.10050` ha prodotto 89 file C# per l'applicazione e 26 per `DBTools.dll`, `NetworkModule.dll`, `mantis_util.exe`, `StartApp.exe`. Output e manifest con hash sono nella directory locale ignorata `.legacy-local/decompilation/`.

SHA256 di `Mantis/Mantis.exe`:

`69a4b5258fd6c44f4b5676708d33ca958d18d513a010882789b81581e02b42f1`

ILSpy restituisce C# ricostruito: non identifica con certezza il linguaggio del progetto originale e non recupera commenti o configurazione di compilazione originali. Il target net10 nel progetto esportato riflette l'ambiente di decompilazione, non la versione .NET originaria. Non è stata ricompilata l'applicazione Windows e non sono stati aperti database Access durante questi confronti.

## Regole applicate

I percorsi C# sono relativi a `.legacy-local/decompilation/Mantis/Mantis/`.

| Area | Evidenza originale | Mantis 2.0 |
| --- | --- | --- |
| Punti | `PlayerClass.MatchPts`: somma GamesWon dei turni inclusi. I risultati dell'interfaccia originale sono 1/0. | Vittoria e BYE salvati 1–0, sconfitta 0–1. Il calcolatore somma i GamesWon effettivi. I pareggi 1/1 dei mock restano conservati; l'interfaccia non introduce un comando pareggio. |
| T1 | `CalcTB3` calcola vittorie − sconfitte con minimo −3; `CalcTB1` somma i contributi degli avversari reali. | Stessa formula. Il BYE conta come vittoria ma non come avversario reale. |
| T2 | `CalcTB2`: somma dei T1 degli avversari. | Stessa formula. |
| T3 | `CalcTB3`: somma dei quadrati dei turni persi; `CompareRank` ordina decrescente. | Stessa formula e direzione. |
| Turno incompleto | Il turno attivo entra in MatchPts/TB soltanto senza incontri aperti, durante lo Swiss. | Il calcolatore esclude l'intero ultimo turno quando contiene risultati PENDING, inclusi vittorie già inserite e BYE. La pagina continua a mostrare l'ultimo turno completo. |
| Sorteggio | `PlayerList.PairingSort`: punti decrescenti, estrazioni casuali dentro ogni fascia; nessun ordinamento T1/T2/T3. | Stesso raggruppamento e metodo di estrazione, con sorgente casuale sostituibile nei test. I Drop sono esclusi dagli incontri dopo il sorteggio. |
| Abbinamenti | `DoStdPairing`, `SimplePair`, `PairingSwap`: avversario casuale valido, scambi nei tavoli già formati, ricerca nelle fasce inferiori. | Pipeline portata in `src/lib/swiss-pairing.ts`; ordine dei tavoli conservato e orientamento iniziale per cognome/nome/ID. |
| Ricerca e ripetizioni | `DoRecPairing`/`PairRecurse`: ricerca senza ripetizioni, poi modalità forzata. | Stessa successione, con la correzione di sicurezza descritta sotto. Un popup avverte se il risultato ripete un avversario o un BYE. |
| BYE | `AssignBye`: legge HasPlayed("BYE"), tenta scambi a pari punti rispettando gli avversari già incontrati. | Storico BYE registrato e stessa ricerca; non si promette un BYE sempre unico quando i vincoli non lo consentono. |
| Top 8 | `Tournament.CreateIndividualPlayerPlayoffs`: quarti 1–8, 4–5, 2–7, 3–6; avanzamento dei tavoli adiacenti. | Stesso ordine dei quarti e stessa progressione. Le semifinali precedenti erano già equivalenti grazie al collegamento incrociato 1/4 e 2/3: il report preliminare le indicava erroneamente come diverse. |

Il codice originale inizializza `Globals.Rnd` con `new Random()`: due esecuzioni possono produrre avversari diversi. La parità dell'algoritmo non implica sorteggi identici fra Windows e web. L'ordinamento dei nomi web usa la collazione italiana; quello Windows dipende dalla cultura di sistema. L'ordine iniziale degli iscritti e la cultura sono ulteriori condizioni del confronto.

## Correzioni intenzionali nel fallback

`PairRecurse`, quando rimane un giocatore che ha già ricevuto un BYE, restituisce `false` senza azzerare `IsPaired`. La ricerca successiva può quindi perdere giocatori o produrre copertura errata. Il port TypeScript annulla il flag su quel ramo e riparte da uno stato pulito prima della modalità forzata. Prima di salvare un turno verifica che ogni iscritto attivo compaia esattamente una volta; un errore annulla la transazione.

Inoltre il completamento finale di `DoRecPairing` assegna un BYE a ogni giocatore con `IsPaired=false` senza ricontrollare `DropFlag`: può quindi reinserire un ritirato. Il port considera soltanto gli attivi. Nei 455 casi provati queste due correzioni riguardano rispettivamente 1 giocatore attivo omesso e 12 casi con un ritirato aggiunto. Sono deviazioni intenzionali dai difetti dell’originale. Entrambi gli esiti sono conservati nel confronto locale.

## Verifica riproducibile

Dalla directory `mantis-clone`, con SDK .NET 10 e dipendenze npm:

```bash
# Solo se strumento e sorgenti decompilati non sono già disponibili:
dotnet tool install ilspycmd --version 11.2.0.10050 --tool-path .legacy-local/tools
.legacy-local/tools/ilspycmd -p -o .legacy-local/decompilation/Mantis ../mantis-old/Mantis/Mantis.exe

npm run test:rules
npm run test:legacy:decompiled
```

Gli script non leggono o scrivono i database dell'applicazione. Hash dei sorgenti e dei membri estratti, input, harness compilati e confronti dettagliati rimangono nella cartella locale di ciascuna verifica.

- **Classifiche:** `verify-decompiled-standings.py` estrae MatchPts, CalcTB3, CalcTB1 e CalcTB2 senza riscriverne i corpi (rimuove solo `override`). Le fixture anonime 132/134 coprono sette turni e 61 righe giocatore-turno. Altri tre casi controllano turno incompleto, BYE, sconfitta tecnica, pareggio e somma di GamesWon non standard: **75 righe complessive, nessuna differenza**. Il comando fallisce per differenze nei punti o negli spareggi. Output: `.legacy-local/decompilation/standings-check/comparison.json`.
- **Abbinamenti:** `verify-decompiled-pairings.py` estrae nove metodi di PlayerList, AddMatchupSorted, Swap e CompareName. I tipi Windows/database sono sostituiti con strutture in memoria; i messaggi Windows sono stub senza effetti. C# e TypeScript ricevono gli stessi valori casuali registrati e lo stesso ordine iniziale. Sono coperti 455 casi: storici, pool da 1 a 60, Drop, BYE precedenti, scambi, ricerca ricorsiva e forzata. Risultato: **442 coincidenze esatte**, **13 correzioni di copertura dei difetti legacy**, **0 altre differenze**. Percorsi usati: 348 standard, 19 ricorsivi, 88 forzati. Output: `.legacy-local/decompilation/pairing-check/comparison.json`.
- **Applicazione:** 28 test automatici superati, oltre ai test degli adattatori legacy e alla build. Il replay UI completo termina con **118 PASS, 0 FAIL, 77 BLOCKED**: i blocchi riguardano gli export Windows mancanti, non errori del replay. Copre sette turni, risultati 1/0, classifiche salvate e mostrate, storico, Drop/rientro nello stesso round, bozza superata, checkpoint, rigenerazione, annullamento e riavvio. Le impronte dei database dell’utente restano identiche prima/dopo il replay. Una verifica UI supplementare isolata conferma i popup dopo generazione e rigenerazione forzata, i quarti nell’ordine originale e le semifinali 1–4 / 2–3 attraverso le azioni reali. Questa prova resta separata dai metodi estratti.

## Conversione dei dati già salvati

```bash
npm run db:align:legacy -- --database prisma/dev.db
npm run db:align:legacy -- --database prisma/test.db
```

Il comando crea prima una copia SQLite consistente in `.legacy-local/backups/`, poi converte in una transazione i risultati 2/0 e 2/1 del vecchio clone in 1/0 secondo il vincitore salvato; mantiene i pareggi 1/1 e gli incontri aperti 0/0. Ricalcola le righe Standing esistenti e aggiorna tutti gli snapshot. Non rigenera gli incontri, non cambia vincitori, iscritti, Drop, ID o teste di serie già assegnate. Riallinea soltanto i numeri dei tavoli dei quarti secondo le teste di serie, lasciando intatti risultati e semifinali. Il ripristino normalizza anche gli snapshot precedenti alla conversione. L'operazione è idempotente.

## Limiti della verifica

Sono prove dei metodi estratti, non un replay completo del programma Windows o una certificazione dell'intera applicazione. Gli export originali restano utili per verificare l'ordine dei pari merito completi, che il sort legacy non rende stabile. Non sono coperti tornei a squadre, fazioni, pod/draft, eliminazione singola generale, gestione integrale dei playoff e tutte le regole di Drop/rientro. I playoff web mantengono separati i punti Swiss. Le soglie dei turni automatici e l'abilitazione della Top 8 già presenti nell'app non sono state ricavate né certificate da questi metodi.
