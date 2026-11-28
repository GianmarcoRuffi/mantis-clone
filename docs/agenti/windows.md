## Gate di rilascio Windows Desktop

La versione desktop di Mantis 2.0 deve rispettare solo questi requisiti di rilascio:

- L'app si apre in una finestra nativa WinForms con WebView2 integrato.
- Il pulsante Classifica generale apre una finestra WebView2 separata dentro Mantis; la navigazione figlia resta limitata all'origine HTTPS configurata e i popup o collegamenti esterni non consentiti vengono bloccati senza browser di sistema.
- Il server Next resta nascosto e attivo solo mentre la finestra e aperta.
- La chiusura con X arresta launcher e server in modo ordinato.
- Il runtime Evergreen WebView2 viene installato silenziosamente se manca.
- L'installer crea due scorciatoie indipendenti: Desktop e menu Start.
- Quando la finestra desktop viene massimizzata, la navigazione e il contenuto principale espandono il proprio contenitore fino a 1920 px restando centrati; lo scorrimento delle tabelle resta contenuto nelle rispettive regioni.
- Il rilascio passa solo se le VM Windows 10 e Windows 11 restituiscono PASS.
- L'evidenza del rilascio deve includere SHA-256 e dimensione dell'installer.

Il payload deve includere l'installer Evergreen Standalone x64 di WebView2, non il bootstrapper dipendente dalla rete, e `schema-engine-windows.exe` per le migrazioni Prisma offline. Il builder verifica entrambi prima di creare l'installer; `node --test windows/test-desktop-static.mjs` copre queste garanzie.

Il builder copia nel payload l'intera cartella `prisma/migrations`. Dopo aver integrato una nuova migrazione nel branch `windows-distribution`, rigenerare l'installer ed eseguire il workflow Windows: la release resta bloccata finché le VM Windows 10 e Windows 11 non restituiscono PASS e non sono registrati hash e dimensione del nuovo pacchetto.

## Evidenza richiesta

| Campo         | Descrizione                                  |
| ------------- | -------------------------------------------- |
| SHA-256       | Hash del file `Mantis-2.0-Setup-x64.exe`     |
| Dimensione    | Dimensione in byte dell'installer            |
| VM Windows 10 | Esito PASS del collaudo release gate         |
| VM Windows 11 | Esito PASS del collaudo release gate         |
| Scorciatoie   | Presenza dei task Desktop e menu Start       |
| Chiusura X    | Evidenza dello shutdown di launcher e server |

## Riferimenti operativi

Il flusso di rilascio resta descritto nel [README](../../README.md#mantis-su-windows) e nel [piano di distribuzione Windows](../../../docs/superpowers/plans/2026-11-27-desktop-windows.md).
