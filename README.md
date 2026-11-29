# Mantis 2.0

Mantis 2.0 è l’applicazione web locale, basata su Next.js e SQLite, con Prisma per il database.

## Conferme e validazione dei moduli

Le conferme e gli errori di validazione dei campi vengono mostrati in dialoghi Mantis. Annullando una conferma l’operazione non viene eseguita; chiudendo un avviso di validazione il focus torna al primo campo da correggere. I messaggi di stato non bloccanti restano visualizzati come toast.

## Mantis su Windows

Su Windows 10 (versione 2004 o successiva) e Windows 11 a 64 bit (Intel/AMD), scarica [Mantis-2.0-Setup-x64.exe](https://github.com/GianmarcoRuffi/mantis-downloads/releases/latest/download/Mantis-2.0-Setup-x64.exe) e conferma la richiesta di privilegi di amministratore. Mantis viene installato per tutti gli utenti, con **Program Files** come destinazione predefinita; nella pagina della cartella puoi scegliere un percorso diverso. L’installer mostra lo stato di avanzamento durante l’installazione di WebView2 e la finalizzazione.

### Pubblicazione dell'installer

Per i maintainer, il workflow in `.github/workflows/windows-distribution.yml` parte
quando viene inviato un tag `vX.Y.Z` uguale alla versione in `package.json`.
Pubblica l'EXE e `SHA256SUMS.txt` su `GianmarcoRuffi/mantis-downloads` solo dopo il
collaudo PASS su Windows 10 e Windows 11. Configurare il secret Actions
`MANTIS_DOWNLOADS_TOKEN` con accesso `Contents: write` limitato a quel repository;
non inserire token nel codice. L'avvio manuale mantiene il collaudo/rerun senza creare
release.

**Installazione con WinGet:** la pubblicazione nel repository community ufficiale è in attesa del Microsoft Contributor License Agreement; la prima proposta è stata chiusa prima dell’accettazione ([PR #491997](https://github.com/microsoft/winget-pkgs/pull/491997)). Dopo aver completato il CLA, inviare il manifest aggiornato e attendere l’accettazione e l’indicizzazione prima di usare `winget install --id GianmarcoRuffi.Mantis --exact --interactive`. Fino ad allora usa il link diretto qui sopra. WinGet verificherà il checksum prima di avviare l’installer, ma ciò non è una firma digitale e Windows può ancora mostrare avvisi relativi all’editore sconosciuto.

Nella pagina delle attività puoi scegliere separatamente le scorciatoie, create nelle posizioni comuni del Desktop e del menu Start. Il collegamento nel menu Start è selezionato per default; l’icona sul desktop no. Avvia **Mantis 2.0** da una delle scorciatoie selezionate: il gestore si apre in una finestra desktop dedicata senza terminale o browser esterno. Il server Next resta locale e nascosto finché la finestra è aperta.
Il pulsante **Classifica generale** apre una finestra separata dentro Mantis. La finestra della classifica resta limitata all’origine HTTPS configurata o pubblica; ogni nuovo popup e navigazione esterna non consentita vengono bloccati, senza aprire il browser di sistema.

Il primo avvio crea un archivio vuoto. Puoi riaprire la finestra tramite la scorciatoia selezionata nell’installer. Chiudi Mantis usando la X della finestra: il launcher arresta anche il server locale e non lascia processi in esecuzione. Per aggiornare, chiudi Mantis e apri il nuovo setup con lo stesso account Windows.

### Trasferire e ripristinare un torneo

Il database e i dati WebView2 restano nel profilo del singolo utente, sotto `%LOCALAPPDATA%\Mantis 2.0`, indipendentemente dalla cartella scelta per il programma. Il database è `%LOCALAPPDATA%\Mantis 2.0\data\mantis.db`. Puoi aprire la cartella incollando il percorso della directory nella barra di Esplora file. Aggiornamento e disinstallazione conservano l’archivio. Prima di applicare migrazioni a un archivio esistente, Mantis crea una copia SQLite verificata in `%LOCALAPPDATA%\Mantis 2.0\backup`. Il log dell’ultimo avvio è in `%LOCALAPPDATA%\Mantis 2.0\log\avvio.log`.

1. Sul PC sorgente crea una copia SQLite coerente. In Windows esci da Mantis. Puoi copiare l’intera cartella `data` a programma chiuso, includendo eventuali file SQLite affiancati. Su Ubuntu il comando seguente crea un singolo file trasferibile da un database Mantis 2.0 esistente. Eseguilo da `mantis-clone` e adatta il percorso sorgente al database effettivamente usato.
2. Sul PC di destinazione installa Mantis e, se è aperto, scegli **Esci**. Apri `%LOCALAPPDATA%\Mantis 2.0`. Se esiste già una cartella `data`, rinominala per conservare l’archivio precedente. Copia qui la cartella `data` trasferita, oppure crea `data` e copiaci il singolo backup col nome `mantis.db`.
3. Avvia Mantis e verifica un torneo e la relativa classifica. La stessa procedura vale per ripristinare un file dalla cartella `backup`. Per rientrare nell’archivio precedente, esci, sposta la nuova cartella e rimetti al suo posto quella conservata al passo 2. Servono un backup SQLite del gestionale locale e una versione di Mantis che ne conosca le migrazioni.

```sh
python3 - <<'BACKUP'
import sqlite3
from contextlib import closing
from pathlib import Path

source = Path("prisma/dev.db").resolve(strict=True)
target = Path("mantis-trasferimento.db")
with target.open("xb"):
    pass
try:
    with closing(sqlite3.connect(source.as_uri() + "?mode=ro", uri=True)) as src, closing(sqlite3.connect(target)) as dst:
        src.backup(dst)
        if dst.execute("PRAGMA integrity_check").fetchall() != [("ok",)] or dst.execute("PRAGMA foreign_key_check").fetchone():
            raise RuntimeError("Backup SQLite non valido")
except BaseException:
    target.unlink(missing_ok=True)
    raise
BACKUP
```

### Distribuzione Windows Desktop

L'applicazione desktop Windows Mantis 2.0 utilizza una finestra nativa WinForms con il controllo WebView2 per visualizzare l'interfaccia utente, senza dipendere da browser esterni o icone nella system tray.

Il server Next.js locale è avviato come processo nascosto e resta attivo solo finché la finestra nativa è aperta. La chiusura della finestra tramite la X provoca l'arresto ordinato del server, garantendo nessun processo residuo.

L'installer fornisce due task indipendenti per la creazione delle scorciatoie:

- Collegamento nel menu Start (selezionato di default)
- Collegamento sul desktop (opzionale)

Il runtime Evergreen di WebView2 è installato silenziosamente se non già presente, senza richiedere alcun browser predefinito.

Prima del rilascio dell'installer, il pacchetto binario deve superare un controllo di integrità e funzionalità eseguito su macchine virtuali Windows 10 e 11 con risultati documentati.

I campi di rilascio documentati includono:

- SHA-256 del pacchetto
- Dimensione del file
- Sistema operativo e build di test in VM
- Presenza e nome delle scorciatoie desktop e start
- Comportamento di chiusura X e shutdown server
- Risultato del test in VM

Queste informazioni garantiscono la qualità e l'affidabilità del rilascio, supportando la tracciabilità e audit.

Ulteriori dettagli e istruzioni d'uso si trovano nei file della documentazione settoriale, in particolare in `docs/agenti/windows.md`.

Per rigenerare l’installer e ripetere il collaudo vedi la [scheda Windows](docs/agenti/windows.md).

## Preparazione su Ubuntu

Requisiti: Node.js/npm e Python 3 (con il modulo SQLite incluso nella distribuzione standard).

```bash
npm ci
test -f .env || cp .env.example .env
npm run db:generate
npm run db:migrate
```

`DATABASE_URL` imposta il database principale e per impostazione iniziale punta a `prisma/dev.db`. Git ignora il file locale `.env`. Il modello versionato è `.env.example`.

Gli script `npm run dev` e `npm run start` ascoltano su `127.0.0.1`.
`npm run db:seed` importa i giocatori mancanti dall’archivio locale legacy e conserva i dati presenti; il sorgente opzionale è `../mantis-old/Mantis/Mantis.mdb` e si può sostituire con `MANTIS_MDB_PATH`.

## Gestire e trasferire i dati

Apri **Gestione dati** (`/data`); online è riservata allo staff, mentre in locale segue la modalità di accesso configurata.
Da questa pagina puoi importare un catalogo JSON v1 (massimo 5 MiB), vedere l’anteprima dei record nuovi e confermare l’importazione. L’import aggiunge giocatori e tornei mancanti senza sovrascrivere dati locali; i tornei storici vengono creati chiusi, senza iscritti, turni o risultati.

L’esportazione del catalogo contiene solo nome, cognome, UDE ID e dati generali dei tornei. Il backup completo è disponibile solo con SQLite locale e, dopo conferma, scarica il database verificato; include anche profili locali e account staff, ma non `classifica.json` né le variabili dell’ambiente. Per PostgreSQL il backup SQLite è disabilitato.

Per preparare il catalogo iniziale dal database Access legacy, esegui dalla root della repo `mantis-clone`:

```bash
npm run catalog:export:mantis -- /percorso/esplicito/mantis-catalog-v1.json
```

Il comando usa per impostazione iniziale `../mantis-old/Mantis/Mantis.mdb`, nell’archivio legacy locale separato; per un altro file imposta `MANTIS_MDB_PATH`. Cerca `mdb-export` nel pacchetto locale `../mantis-old/.mdbtools-local` oppure nel `PATH`. Senza MDB il comando si ferma con un errore esplicito. Rifiuta codici non supportati e avvisa quando applica i valori predefiniti ai metadati mancanti. Prima di pubblicare, verifica il JSON importandolo in un database di prova e controlla i campi e i conteggi. Pubblica manualmente il file come asset `mantis-catalog-v1.json` in una release di `GianmarcoRuffi/mantis-downloads`; non aggiungere il catalogo con dati reali al repository applicativo.

## Preparare il database di test

```bash
npm run db:test:prepare
```

Il comando crea `prisma/test.db` con un backup SQLite coerente anche mentre il database principale è in uso. Verifica l’integrità, le chiavi esterne e lo stato delle migrazioni. Non esegue il seed e non sovrascrive una copia di test che esiste già. Una copia incompleta viene eliminata in caso di errore.

## Avviare l’applicazione sui dati di test

Per aggiungere 72 giocatori fittizi e sei tornei Swiss pronti per le prove:

```bash
npm run db:test:populate
```

Il comando usa esclusivamente `prisma/test.db` e conserva i dati esistenti. I
giocatori ricevono un UDE ID temporaneo. I tornei hanno il prefisso `MOCK` e
comprendono tre scenari da avviare con 20, 30 o 50 iscritti, uno con 24 iscritti
al secondo turno, uno con 30 al terzo e uno con 60 al quarto. I tornei in
corso includono risultati, classifiche dei turni completati e incontri ancora
da riportare nel turno corrente. Rieseguire il comando non duplica i dati e
conserva le modifiche apportate ai tornei mock già presenti.

Se avvii l'app con `npm run dev` sul database predefinito `prisma/dev.db`,
aggiungi i mock a quel database con `npm run db:populate`. Se usi un altro
percorso, specificalo con
`npx tsx prisma/populate-test.ts --database /percorso/database.db`.
Anche questi comandi conservano i dati esistenti ed evitano duplicati.

```bash
npm run dev:test
```

Apri <http://127.0.0.1:3000>. Il comando usa esclusivamente `prisma/test.db` e accetta connessioni solo da Ubuntu locale. Premi `Ctrl+C` per arrestare il server.

Per avviare la versione ottimizzata, esegui `npm run build` e poi `npm run start:test`.
Se la porta predefinita è occupata, puoi sceglierne una libera: `MANTIS_TEST_PORT=3001 npm run dev:test`.

Le modifiche effettuate dal server rimangono nella copia di test anche dopo l’arresto e il riavvio. Ferma il server prima di ricrearla:

```bash
rm prisma/test.db
npm run db:test:prepare
```

Il comando di preparazione si ferma se la copia esiste. La rimozione esplicita cancella **solo la copia di test** e ne consente la ricreazione dal database principale.

## Gestione del torneo

Se lasci vuoto il campo UDE / Konami ID nella scheda Giocatori o durante
l’iscrizione, Mantis assegna un codice temporaneo casuale con quattro cifre,
una lettera e altre quattro cifre, per esempio `2601X9149`. Alla prima
pubblicazione il circuito usa lo stesso codice per il nuovo profilo.

La scheda **Iscritti** raccoglie le iscrizioni; **Torneo** presenta abbinamenti e
classifica a sinistra, comandi e inserimento risultati a destra, come nel Mantis
originale. Seleziona una riga o un numero di tavolo per registrare il vincitore,
segnare il Drop oppure riportare il risultato a **Non riportato**.

**Abbina round** genera il primo turno o, quando tutti i risultati sono presenti,
chiude quello corrente e genera il successivo. Non occorre premere “Fine Round”.
**Chiudi Torneo**, accanto ai pulsanti PDF, salva anche la classifica
dell'ultimo turno completo. La
navigazione fra round precedenti e successivi consulta soltanto turni esistenti.

In **Abbinamenti manuali**, gli split e i nuovi incontri restano in bozza fino a
**Salva ed esci**. **Annulla** li scarta tutti. Al salvataggio, i giocatori lasciati
senza avversario ricevono un BYE; incontri e BYE non modificati conservano i loro
risultati. Se nel frattempo il torneo è cambiato, riaprire la finestra prima di
riprovare. I comandi di ripristino sono raccolti in **Altre azioni**.
**Ripristina round annullato** recupera il round con i risultati salvati. Il
recupero resta disponibile fino alla successiva modifica del torneo.

## Spareggi della classifica

- **T1:** somma delle differenze tra vittorie e sconfitte degli avversari incontrati. Il contributo di ogni singolo avversario è limitato a un minimo di −3; il totale T1 può essere inferiore a −3.
- **T2:** somma dei T1 degli avversari incontrati.
- **T3:** somma dei quadrati dei numeri dei turni persi. Per esempio, sconfitte ai turni 2 e 5 danno `2² + 5² = 29`.

Vittoria e BYE valgono 1 punto (risultato 1–0 / 0–1). Punti e spareggi includono soltanto i turni completi fino a quello considerato. Per verificare le formule: `npm run test:standings`.

## Confronto con i tornei legacy

È disponibile anche una [verifica mediante decompilazione](docs/LEGACY-DECOMPILATION.md)
del programma .NET originale. Punti, spareggi, sorteggio Swiss, scambi e storico
BYE sono stati allineati ai metodi estratti; la Top 8 usa l’ordine originale dei
tavoli. Verifiche: `npm run test:rules` e `npm run test:legacy:decompiled`.
Il rapporto documenta due correzioni intenzionali nel fallback legacy e
i limiti della parità. La prova resta distinta dal replay completo su Windows.

Sono disponibili fixture anonime dei tornei storici 132 (10 giocatori, 4 turni) e
134 (7 giocatori, 3 turni, bye), con suite di confronto e replay dell'interfaccia:

```bash
npm run test:legacy:tools
npm run test:legacy
npm run test:legacy:ui
```

Le classifiche attese richiedono gli export XML/HTML del programma originale su Windows.
Senza questi riferimenti il confronto segnala **BLOCKED** (uscita 2), mai una coincidenza
certificata. Il replay UI usa database e build temporanei separati. Procedura di
esportazione, importazione e lettura dei rapporti: [guida completa](tests/fixtures/legacy/README.md).
Esiti del replay e limiti riscontrati: [rapporto iniziale](tests/fixtures/legacy/REPORT.md).

## Analisi preliminare

L’archivio locale `mantis-old/Mantis` contiene il programma Windows e il database Access originari, senza i sorgenti dell’applicazione; non è una dipendenza della build o del runtime web. L’importatore disponibile porta nel clone i giocatori locali, ma non i tornei e gli incontri storici. La build web e le pagine principali sono state verificate su Ubuntu.

Prima di usare il clone in un torneo reale, considera questi punti ancora da specificare o correggere:

- i risultati si inseriscono come vittoria 1–0 o sconfitta 0–1, senza punteggi parziali o pareggi;
- l’eliminazione di un giocatore rimuove dati collegati ai tornei conclusi e ne altera lo storico;
- i checkpoint manuali e il ripristino del torneo hanno comportamenti da verificare;
- alcune operazioni validano lo stato prima di aprire la transazione, con un possibile problema in caso di richieste simultanee;

L’allineamento descritto sopra copre lo Swiss individuale; gli altri formati e l’aggiornamento delle dipendenze restano separati. Il progetto usa Next.js 14, una versione non più supportata; prima di esporre l’applicazione in rete occorre pianificare un aggiornamento. La verifica dell’audit npm ha inoltre segnalato vulnerabilità nelle dipendenze, incluso un avviso DoS per applicazioni con Server Actions: il numero totale dell’audit non implica che ogni problema sia raggiungibile in questo progetto.

## Turni automatici e Top 8

I nuovi tornei Swiss propongono il numero automatico di turni in base agli iscritti;
prima dell'avvio è possibile scegliere un conteggio personalizzato nella scheda
Iscritti. Il conteggio si fissa al primo turno e non cambia con i Drop.
Gli abbinamenti automatici sorteggiano per fasce di punti, poi tentano scambi e
ricerca ricorsiva secondo il Mantis originale. Il BYE viene assegnato per ultimo.
Per convertire un database precedente con backup automatico:
`npm run db:align:legacy -- --database prisma/dev.db` (usare `prisma/test.db` per
la copia di prova). Incontri e vincitori già salvati vengono conservati.

I risultati storici richiedono **Sblocca modifica**; cambiando turno o ricaricando
la pagina il lucchetto si richiude. Dopo l'ultimo turno completo, **Classifica
finale** conferma lo Swiss. Con almeno cinque turni e otto giocatori attivi,
**Genera abbinamenti Top 8** apre quarti, semifinali e finale con teste di serie
fisse. I playoff non modificano i punti Swiss. Per correggere lo Swiss bisogna
prima annullare la Top 8; correggere un playoff precedente elimina, previa
conferma, gli incontri delle fasi successive. Sono disponibili anche i PDF delle
singole fasi. La chiusura di un torneo con playoff richiede il campione.

Dopo l'aggiornamento applicare le migrazioni e rigenerare Prisma:
`npx prisma migrate deploy` e `npm run db:generate`.
Per la copia di test: `DATABASE_URL=file:./test.db npx prisma migrate deploy`.

Per i tornei a eliminazione singola il numero di turni è automatico. Il primo
turno assegna i BYE per completare il tabellone e nei successivi avanzano solo
i vincitori. Per correggere una semifinale già superata, annullare prima la finale.

## Classifica generale

Il servizio in `rating-service` espone la pagina pubblica e registra gli invii
Yu-Gi-Oh! in un Durable Object SQLite. Prima di avviare o distribuire il Worker,
eseguire `npm run build:rating-assets` da `mantis-clone` per preparare PDFKit e il
font del download. Per provarlo, eseguire `npx wrangler@4 dev` da `rating-service`. Configurare il segreto `ORGANIZERS`
come oggetto JSON che associa ogni organizzatore a un token distinto. In locale
usare un file privato `.dev.vars`. Sul server usare `wrangler secret put ORGANIZERS`.
Per pubblicare il Worker eseguire `wrangler deploy` nella stessa directory.

In Mantis impostare `RATING_SERVICE_URL` e applicare le migrazioni Prisma,
quindi rigenerare il client. L'endpoint richiede un token Bearer personale
dell'organizzatore: richiederlo all'amministratore della classifica; account e
password non sono supportati. In locale, chiudere il torneo e usare il pulsante
accanto ai PDF: se il token non è configurato, la modale permette di inserirlo
e salvarlo nel profilo dell'app. Il token non fa parte del database né degli
export. Su Vercel l'amministratore deve configurare `RATING_TOKEN` tra i segreti
server; non è modificabile dalla modale.

Verificare data e categoria nel riquadro **Classifica generale** prima
dell'invio. L'invio usa gli ID già presenti nell'anagrafica. Se un nuovo profilo
ha già un codice temporaneo nel formato del circuito, il Worker riserva quel
codice. Per gli invii precedenti che non lo includono, il Worker può assegnare
un codice autonomamente. Dopo una riapertura la classifica cambia soltanto al
nuovo invio. Un errore di rete permette di riprovare con gli stessi risultati;
un token rifiutato apre di nuovo la modale e conserva i risultati pendenti per
il retry. Durante il retry restano bloccati riapertura, annullamento e recupero
del round. In caso di conflitto verificare le revisioni mostrate e usare
**Conferma riconciliazione** per inviare i risultati sulla revisione online. Il
rating ordina i tornei per data di gioco e, nello stesso giorno, per ID.
Aggiornare il Worker prima del gestionale.

Test del motore con `npm run test:rules`. Test del servizio e del browser con
`npm run test:rating` (Node 22.13+ e Chromium Playwright).
Per ripetere anche il percorso completo con il runtime Cloudflare, avviare
Wrangler con storage locale temporaneo dedicato e un token di prova `fixture`,
poi eseguire `MANTIS_RATING_EMULATOR_URL=http://127.0.0.1:8787 npm run test:rating`.

### Aggiungere un organizzatore al circuito

Sul PC amministrativo la mappa dei token è conservata nel file privato
`~/.local/share/mantis/cloudflare/organizers.json` (permessi 600).
Aggiungere una voce con un identificatore stabile e un token casuale generato
da un gestore di password. Conservare le voci esistenti, perché Cloudflare
sostituisce il valore completo del segreto. Dalla directory `rating-service`,
con Wrangler autenticato nell’account del circuito, sincronizzare la mappa:

```bash
npx wrangler@4 secret put ORGANIZERS < "$HOME/.local/share/mantis/cloudflare/organizers.json"
```

Comunicare al nuovo organizzatore il suo token tramite un canale privato.
Nella sua installazione configurare `RATING_TOKEN` e assegnare a
`RATING_SERVICE_URL` il valore `https://mantis-classifica.mantis-circuito.workers.dev`.

## Gestionale online

Il [gestionale online](https://mantis-gestionale.vercel.app) usa Neon PostgreSQL a Francoforte. Gli organizzatori
accedono con username e password. L’amministratore gestisce lo staff in
`/staff`; ogni password iniziale o reimpostata va cambiata in `/account`.
Le nuove password richiedono almeno 6 caratteri, una maiuscola e un simbolo o segno di punteggiatura. Il login locale è facoltativo su SQLite. Per provarlo impostare
`MANTIS_LOGIN=required`, applicare le migrazioni e usare
`npx tsx scripts/bootstrap-admin.ts` sul database di prova.

Lo schema di riferimento è `prisma/schema.prisma`. Dopo una modifica,
rigenerare la variante cloud con `node scripts/cloud-schema.mjs` e preparare
le migrazioni per entrambi i provider. Sul database PostgreSQL applicare
`npx prisma migrate deploy --schema prisma/postgres/schema.prisma`.
Per pubblicare dal progetto collegato usare `scripts/deploy-online.sh`.
Il comando prepara una directory temporanea con i soli file applicativi.

Sul PC amministrativo i parametri Neon sono nel file privato
`~/.local/share/mantis/online/production.env`. Con le variabili esportate e i
client PostgreSQL 18 nel PATH, da questa directory. Sul PC amministrativo sono
già disponibili con questa configurazione Bash:

```bash
set -a
source "$HOME/.local/share/mantis/online/production.env"
set +a
export PATH="$HOME/.local/share/mantis/online/pg-tools/usr/lib/postgresql/18/bin:$PATH"
export LD_LIBRARY_PATH="$HOME/.local/share/mantis/online/pg-tools/usr/lib/x86_64-linux-gnu${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}"
```

- `python3 scripts/import-online.py [--mdb /percorso/Mantis.mdb]` confronta le identità dei 373 giocatori Access con SQLite e importa le corrispondenze nel database configurato; senza `--mdb` usa l’archivio legacy sibling locale.
- `python3 scripts/backup-online.py /percorso/nuovo.dump` crea una copia privata con dati, hash delle password dello staff e schema.
- Per verificare il ripristino, impostare le variabili standard PGHOST, PGUSER,
  PGPASSWORD e PGSSLMODE per l’istanza di prova, creare un database vuoto e
  usare `pg_restore --exit-on-error --no-owner --no-acl -d nome_database nuovo.dump`.
  Confrontare anagrafica, identificativi e conteggi dei tornei con l’origine.

Il primo accesso admin è conservato sul PC amministrativo nel file privato
`~/.local/share/mantis/online/admin-iniziale.txt`. Il backup di lancio è
`~/.local/share/mantis/online/lancio.dump`.
