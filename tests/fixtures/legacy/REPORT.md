# Esito del confronto — 16 novembre 2026

Aggiornamento 17 novembre: dopo l’allineamento delle regole, il replay completo
termina con **118 PASS, 0 FAIL, 77 BLOCKED** (export Windows mancanti).
Il confronto diretto con i metodi C# estratti e le correzioni sono documentati nel
[rapporto di allineamento](../../../docs/LEGACY-DECOMPILATION.md).
Le sezioni seguenti conservano la cronologia delle verifiche del 16 novembre.

**La coincidenza con il legacy non è ancora certificabile:** mancano gli export
XML/HTML delle classifiche originali. Le fixture contengono incontri autentici;
nessuna classifica attesa è stata ricavata dal clone.

## Verifiche aggiornate

Il replay UI aggiornato completa i tornei 132 e 134 (sette turni, 61 righe
giocatore-turno), la consultazione dello storico e il riavvio del server.
Il primo replay completo della nuova interfaccia ha prodotto **117 PASS, 0 FAIL,
77 BLOCKED**, uscita **2**. I blocchi riguardano esclusivamente l'assenza dei
riferimenti originali: calcolo, dati salvati e UI risultano coerenti fra loro.
Un secondo replay sulla UI aggiornata ha completato tutti i sette turni, poi si è
fermato nei controlli supplementari per un'asserzione del test eseguita prima del
completamento della navigazione (`ui.md`: 95 PASS, 2 FAIL, 56 BLOCKED). L'attesa
è stata corretta; un successivo tentativo dei soli controlli ha evidenziato un menu
aperto che copriva il comando di rigenerazione nel test. Anche questa sequenza è
stata corretta.

La riesecuzione finale dei soli controlli è **PASS: 5 PASS, 0 FAIL, 0 BLOCKED**,
uscita **0** ([rapporto controlli](../../../test-results/legacy/ui-controls.md)).
Verifica bozza superata fra due schede senza sovrascritture, annullamento ultima
azione, rigenerazione, annullamento round, blocco avanzamento/chiusura con risultati
mancanti e isolamento dei database. Il riavvio completo con verifica dei sette
round è stato superato nel primo replay; non è stato ripetuto dopo le sole correzioni
del test. `ui.md` conserva l'esito del secondo tentativo, non un nuovo PASS completo.

La suite usa il comando unico “Abbina round”, verifica la classifica del round
completato prima dell'avanzamento e quella persistita dopo avanzamento/chiusura.
Copre inoltre reset “Non riportato”, Drop/Ripristina nello stesso round,
modifiche manuali in bozza, annullamento e assegnazione dei BYE residui.

Rapporti dettagliati: [calcolo](../../../test-results/legacy/calculation.md),
[interfaccia](../../../test-results/legacy/ui.md) e relativi JSON nella stessa cartella.
Questi artefatti locali sono esclusi da Git e si rigenerano con la procedura documentata.

## Split multipli: problema risolto

Il blocco del secondo split con pool già attivo, rilevato nel replay del
10 novembre, è risolto dalla nuova finestra manuale. Il replay separa tutti gli
incontri nella stessa finestra, verifica che il database resti intatto fino a
“Salva ed esci”, ricompone gli abbinamenti delle fixture e salva una sola volta.
Il workaround delle conferme aperte in schede separate è stato eliminato.

## Isolamento e ripristino durante lo sviluppo

Il client Prisma preesistente era stato generato con `file:./dev.db` fisso, mentre
lo schema corrente usa `DATABASE_URL`. Nei primi tentativi ciò ha creato per errore
tre tornei di prova e venti giocatori nel database principale. Queste sole righe,
identificate dagli ID creati dalla suite e verificate prive di incontri, classifiche
o checkpoint, sono state rimosse in una transazione insieme alle venti iscrizioni.
Il database è tornato a 373 giocatori, un torneo, 40 iscrizioni, 60 incontri,
80 righe Standing e 46 checkpoint. Le righe applicative preesistenti non sono state modificate.

Il client è stato rigenerato. Il runner ora rifiuta un client con URL fisso, verifica
il percorso SQLite effettivo prima della pulizia della copia, controlla un marcatore
leggibile esclusivamente dal database temporaneo prima di scrivere tramite UI e
confronta le impronte logiche di `dev.db` e `test.db` prima/dopo. Database, sorgenti
copiate e build del runner vengono rimossi a fine esecuzione; il server sulla porta
3000 viene lasciato in esecuzione.

## Passo necessario per completare la certificazione

Esportare su Windows le sette classifiche dei tornei 132/134, trascriverle e importarle
con la [procedura documentata](README.md), quindi ripetere `test:legacy` e
`test:legacy:ui`. Vanno preservati valori numerici e ordine originali, anche nei pari
merito. Le differenze di punti, spareggi o posizioni diventeranno FAIL dettagliati;
la suite non modifica valori attesi o applicazione per ottenere un risultato positivo.
