## Gate di rilascio Windows Desktop

La versione desktop di Mantis 2.0 deve rispettare solo questi requisiti di rilascio:

- L'app si apre in una finestra nativa WinForms con WebView2 integrato.
- Il pulsante Classifica generale apre una finestra WebView2 separata dentro Mantis; la navigazione figlia resta limitata all'origine HTTPS configurata e i popup o collegamenti esterni non consentiti vengono bloccati senza browser di sistema.
- Il server Next resta nascosto e attivo solo mentre la finestra e aperta.
- La chiusura con X arresta launcher e server in modo ordinato.
- Il runtime Evergreen WebView2 viene installato silenziosamente se manca.
- L'installer richiede privilegi di amministratore, installa per tutti gli utenti e propone Program Files come destinazione predefinita; la pagina di scelta della cartella resta disponibile.
- La pagina delle attività mantiene selezioni indipendenti per le scorciatoie nel Desktop comune e nel menu Start comune.
- Il progresso resta visibile durante l'installazione di WebView2 e la finalizzazione.
- Database, backup, log e profilo WebView2 restano nei dati dell'utente sotto `%LOCALAPPDATA%\Mantis 2.0`; l'installazione machine-wide non li sposta o elimina.
- Quando la finestra desktop viene massimizzata, la navigazione e il contenuto principale espandono il proprio contenitore fino a 1920 px restando centrati; lo scorrimento delle tabelle resta contenuto nelle rispettive regioni.
- Il rilascio passa solo se le VM Windows 10 e Windows 11 restituiscono PASS.
- L'evidenza del rilascio deve includere SHA-256 e dimensione dell'installer.

Il workflow compila il pacchetto una sola volta e poi collauda l’installer su Windows 10 e Windows 11: installazione (destinazione predefinita su Windows 10 e cartella personalizzata con spazi su Windows 11), creazione del database, avvio e chiusura pulita, quindi flussi frontend nella WebView2 realmente incorporata. Il test desktop crea un torneo sintetico, registra giocatori, genera un round, salva un risultato, chiude il torneo e invia i risultati a un mock rating locale; verifica anche la scadenza del timer, non la riproduzione audio. Non installa un browser separato e non contatta il servizio rating reale. Il debugging WebView2 è abilitato solo per il test, resta su loopback e usa un profilo temporaneo rimosso alla chiusura. La pubblicazione resta bloccata finché entrambi i sistemi non restituiscono PASS.

Per eseguire localmente le regressioni frontend browser usa `npm run test:frontend`. Ogni test usa database temporanei; il mock rating accetta solo loopback. Per la copertura dell’applicazione Windows installata, il runner è `windows/test-webview2.mjs` e viene invocato dal collaudo VM, non avviando un browser autonomo.

Il payload deve includere l'installer Evergreen Standalone x64 di WebView2, non il bootstrapper dipendente dalla rete, e `schema-engine-windows.exe` per le migrazioni Prisma offline. Il builder verifica entrambi prima di creare l'installer; `node --test windows/test-desktop-static.mjs` copre queste garanzie.

La distribuzione WinGet è bloccata dal Microsoft Contributor License Agreement: la proposta iniziale [PR #491997](https://github.com/microsoft/winget-pkgs/pull/491997) è stata chiusa prima dell'accettazione. Dopo il completamento del CLA, inviare un nuovo manifest in `winget/manifests/<versione>` con URL e SHA-256 esatti dell'EXE già pubblicato. Documentare `winget install --id GianmarcoRuffi.Mantis --exact --interactive` come disponibile solo dopo accettazione e indicizzazione. WinGet verifica l'hash prima di avviare l'installer, ma non firma l'EXE e non elimina gli avvisi di SmartScreen o di editore sconosciuto.

Il builder copia nel payload l'intera cartella `prisma/migrations`. Per una nuova
release, allineare la versione `package.json`, inviare il tag `vX.Y.Z` corrispondente
e lasciare che il workflow compili l'installer e lo collaudi su Windows 10 e Windows 11.
Solo dopo due esiti PASS il workflow crea la release in `GianmarcoRuffi/mantis-downloads`
con EXE e `SHA256SUMS.txt`. Configurare il secret Actions
`MANTIS_DOWNLOADS_TOKEN` con `Contents: write` limitato a quel repository. Gli avvii
manuali/rerun servono solo al QA e non pubblicano release.

## Token della classifica

Il launcher imposta `MANTIS_CONFIG_DIR` in `%LOCALAPPDATA%\Mantis 2.0`. Per il token consulta la [scheda rating](rating.md#classifica-generale).

## Catalogo iniziale legacy

Per la conversione e la pubblicazione consulta [Gestire e trasferire i dati](../../README.md#gestire-e-trasferire-i-dati).

## Evidenza richiesta

| Campo         | Descrizione                                  |
| ------------- | -------------------------------------------- |
| SHA-256       | Hash del file `Mantis-2.0-Setup-x64.exe`     |
| Dimensione    | Dimensione in byte dell'installer            |
| VM Windows 10 | Esito PASS del collaudo release gate         |
| VM Windows 11 | Esito PASS del collaudo release gate         |
| Destinazione  | Program Files predefinita e percorso custom con spazi |
| Scorciatoie   | Presenza dei task Desktop e menu Start       |
| Chiusura X    | Evidenza dello shutdown di launcher e server |

## Riferimenti operativi

Il flusso per utenti e maintainer è nel [README](../../README.md#mantis-su-windows).
