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

Il workflow compila il pacchetto una sola volta e poi esegue smoke test offline essenziali su Windows 10 e Windows 11: installazione (destinazione predefinita su Windows 10 e cartella personalizzata con spazi su Windows 11), creazione del database, avvio e chiusura pulita. Il gate non installa browser di test e non ripete test di torneo o matrici di reinstallazione. La pubblicazione resta bloccata finché entrambi i sistemi non restituiscono PASS.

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

L'organizzatore richiede il token Bearer all'amministratore della classifica;
account e password non sono accettati dall'endpoint. Inserirlo nella modale
mostrata al primo invio: il launcher imposta `MANTIS_CONFIG_DIR` nel profilo
`%LOCALAPPDATA%\Mantis 2.0` e il token viene salvato in `classifica.json`,
separato dal database SQLite, dai backup e dagli export. Dopo un 401/403 la
modale si riapre e il risultato pendente resta disponibile per il retry. Per
il gestionale online su Vercel, invece, l'amministratore configura `RATING_TOKEN`
nei segreti server; non va inserito nella configurazione desktop.

## Catalogo iniziale legacy

Per convertire i dati Access prima di pubblicare il catalogo scaricabile, eseguire dalla root della repo `mantis-clone`:

```bash
npm run catalog:export:mantis -- /percorso/esplicito/mantis-catalog-v1.json
```

Il comando usa per impostazione iniziale `../mantis-old/Mantis/Mantis.mdb`, nell'archivio locale separato; per un altro file impostare `MANTIS_MDB_PATH`. Richiede `mdb-export` (`../mantis-old/.mdbtools-local` o `PATH`), si arresta con un errore esplicito se il MDB manca e non pubblica né inserisce il JSON nel repository. Controllare l'anteprima d'importazione in un database di prova e verificare i metadati predefiniti segnalati dal comando. Solo dopo il controllo manuale allegare `mantis-catalog-v1.json` a una release di `GianmarcoRuffi/mantis-downloads`.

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

Il flusso di rilascio resta descritto nel [README](../../README.md#mantis-su-windows) e nel [piano di distribuzione Windows](../../../docs/superpowers/plans/2026-11-27-desktop-windows.md).
