# Riferimenti di parità Mantis legacy → 2.0

Questo dossier raccoglie schermate, flussi e copertura per la replica delle operazioni del programma Windows dentro Mantis 2.0. Le immagini sono catture dell'app legacy, non mockup: nome e righe giocatore sono oscurati dove comparivano. Usare i controlli e la sequenza del legacy come riferimento funzionale; mantenere componenti, navigazione e stile del gestionale web.

## Schermate

| File | Vista legacy | Evidenza utile |
|---|---|---|
| [01-enrollment.png](screenshots/01-enrollment.png) | Iscrizione e ricerca | Inserimento rapido, ID temporaneo, ricerca globale, filtro iscritti, stampa e disposizione giocatori. |
| [02-tournament-workspace.png](screenshots/02-tournament-workspace.png) | Operazioni del turno | Elenco per tavolo o giocatore, risultati, drop, correzioni, riparazione abbinamenti e playoff. |
| [03-standings.png](screenshots/03-standings.png) | Classifica | Posizione, giocatore, VP e spareggi T1/T2/T3; l'identità del giocatore è oscurata. |
| [04-pairings.png](screenshots/04-pairings.png) | Abbinamenti | Tavolo, giocatori e risultato; dati dei giocatori oscurati. |
| [05-timer.png](screenshots/05-timer.png) | Timer | Aggiunta torneo, elenco timer e accesso alle opzioni. |
| [06-documents.png](screenshots/06-documents.png) | Documenti | Categoria, selezione documento, anteprima e stampa. |
| [07-player-profile.png](screenshots/07-player-profile.png) | Dati giocatore | ID, stato locale, anagrafica, indirizzo, nascita, sesso, telefoni ed email; i campi erano vuoti nella cattura. |
| [08-archive.png](screenshots/08-archive.png) | Archivio | Tornei chiusi, visualizzazione, riapertura, rimozione dall'elenco e filtro per tutti i chiusi. |
| [09-new-tournament.png](screenshots/09-new-tournament.png) | Nuovo torneo | Dati ufficiali, località, organizzatore, arbitri, gioco/formato, abbinamenti, data e ora. |
| [10-tournament-advanced.png](screenshots/10-tournament-advanced.png) | Opzioni avanzate | Fasce d'età, squadre, Hobby League, fazioni, partecipazione e obiettivi. |
| [11-timer-options.png](screenshots/11-timer-options.png) | Configurazione timer | Gioco, durata del turno e avvisi programmati. |
| [12-tournament-defaults.png](screenshots/12-tournament-defaults.png) | Default torneo | Gioco, nome, organizzatore, capo arbitro, località, formato e abbinamenti. |
| [13-other-options.png](screenshots/13-other-options.png) | Altre opzioni | Preferenza per marcare i giocatori Pro. |
| [14-player-history.png](screenshots/14-player-history.png) | Storico incontri | Selezione del giocatore, elenco partite, stampa e chiusura. |
| [15-draft-manager.png](screenshots/15-draft-manager.png) | Gestione tavoli draft | Pod, ripristino, stampa, spostamento giocatore e salvataggio; elenco giocatori oscurato. |
| [16-penalty-precondition.png](screenshots/16-penalty-precondition.png) | Precondizione penalità | Il torneo deve avere almeno un arbitro configurato prima di registrare penalità. |

## Copertura nel 2.0

| Funzione legacy | Stato nel 2.0 | Punti di ingresso / gap |
|---|---|---|
| Anagrafica essenziale e ID UDE | Presente | `src/app/players/`, `src/lib/actions.ts`; appena estesa con dati locali nel form e nello schema. |
| Ricerca/iscrizione torneo e creazione rapida | Presente con differenze | Dettaglio torneo e `PlayerPicker`; stampa roster PDF aggiunta. La ricerca globale per CAP non è richiesta. |
| Impostazione torneo | Parziale | `src/app/tournaments/new/` e i dati evento nel dettaglio; località, organizzatore e arbitri sono salvabili. Le opzioni avanzate sono state verificate ma non sono richieste; i dati UDE ufficiali sono esclusi. |
| Turni, risultati, ripristino e classifica | Presente con differenze UI | `src/components/tournament-workspace.tsx`, `src/lib/actions.ts`, `src/lib/standings.ts`; non copiare la palette desktop. |
| Modifica manuale e riparazione abbinamenti | Presente | `src/lib/manual-pairing.ts`, `src/lib/swiss-pairing.ts`; confrontare stati e vincoli nei riferimenti. |
| Playoff / eliminazione | Parziale | Top 8 e singola eliminazione presenti; il dossier non specifica abbastanza la regola legacy Top X per replicarla. Il draft è un flusso distinto di pod, spostamenti e stampa. |
| Archivio / riapertura / checkpoint | Presente | Lista tornei, chiusura/riapertura e snapshot esistenti. |
| Storico incontri stampabile | Parziale | La cronologia esiste nei dati e nella vista torneo, ma manca la ricerca dedicata per giocatore e la stampa separata. |
| Profilo esteso giocatore e metadati evento | Implementato in questo ramo | Profilo personale locale e metadati torneo; `src/lib/publish-rating.ts` mantiene una proiezione remota esplicita, senza dati personali o metadati evento. |
| Timer | Presente nella forma richiesta | Durata in minuti, pagina dedicata con countdown grande e avviso sonoro allo zero; gli avvisi intermedi configurabili del legacy non sono inclusi. |
| Libreria documenti e stampa | Non prioritaria | Il legacy mostra un catalogo di istruzioni/documenti statici con anteprima; i PDF del gestionale coprono roster, abbinamenti e classifiche. Non è emersa una necessità operativa per replicare il catalogo. |
| Tavoli draft / pod | Mancante | Nessun modello o flusso dedicato; le penalità non sono richieste. |
| Assegnazione/casualità tavoli | Parziale | Gli abbinamenti assegnano tavoli numerati in sequenza e il workspace permette di selezionare un tavolo; mancano rinumerazione, tavolo iniziale personalizzato e sorteggio del tavolo. |
| Export/import locale | Parziale | PDF disponibili per roster, abbinamenti, classifiche e playoff; import/export XML o file per trasferire e ricostruire un torneo non è presente. |

Le opzioni avanzate visibili nel legacy sono fasce d'età, struttura a squadre, Hobby League, abbinamenti solo fra fazioni nemiche, sola partecipazione e obiettivi. Non sono necessarie per il flusso selezionato al momento. Il dossier non documenta i dettagli decisionali della regola Top X: prima di implementarla serve un riferimento verificabile. Il draft invece è chiaramente la gestione dei pod: crearli o ripristinarli, spostare un giocatore, stampare assegnazioni/moduli e salvare la disposizione.

## Flusso di design suggerito

La vista operativa del torneo deve mantenere un contesto persistente (nome, stato e round selezionato), con sezioni per iscritti, turno, classifica e storico. Dentro il turno, tenere tabella e azione sul match vicine; rendere chiaro se si sta inserendo un risultato corrente o correggendo uno storico, se il torneo è chiuso e quali azioni sono bloccate. Le conferme di chiusura, annullamento, rimozione, import e ripristino devono esplicitare l'effetto sui dati.

Usare tabelle compatte a larghezza adattiva, barre di azioni coerenti con quelle già presenti nel workspace 2.0, stati vuoti con un passo successivo utile e dialog accessibili per operazioni di supporto. Per strumenti secondari partire da pannelli autonomi raggiungibili dal contesto del torneo, senza appesantire la schermata di inserimento risultati.
