# Distribuzione Windows

La versione desktop usa la linea SQLite del repository. Il [workflow](../../../.github/workflows/windows-distribution.yml) compila su Windows x64 da un checkout pulito, con Node ufficiale 22.23.4 x64 e Inno Setup 6. Da `mantis-clone` esegui `npm ci` e `npm run package:windows`. Se Inno è in un percorso personalizzato, imposta `ISCC` al percorso completo di `ISCC.exe`. Il risultato è `build/windows/Mantis-2.0-Setup-x64.exe`. Il workflow verifica l’installer prima di allegarlo.

[package.mjs](../../windows/package.mjs) prepara Next standalone, Prisma, risorse PDF, SDK WebView2 e runtime Evergreen x64. [Launcher.cs](../../windows/Launcher.cs) gestisce l’istanza per sessione, la finestra WinForms con WebView2 e l’arresto ordinato del server alla chiusura. [start.mjs](../../windows/start.mjs) assegna una porta di loopback, legge la configurazione dell’organizzatore e attende la dashboard. [database.mjs](../../windows/database.mjs) verifica la storia delle migrazioni e prepara il backup prima dell’aggiornamento. I percorsi dati e il ripristino sono descritti nel [README](../../README.md#mantis-su-windows).

L’installer presenta due task indipendenti: `desktopicon` e `startmenuicon`. Il collegamento Start è selezionato e quello Desktop è opzionale. Il runtime Evergreen viene installato silenziosamente dal setup se non è già presente e non richiede di usare Edge o un altro browser predefinito.

Per collaudare l’artefatto usa un account Windows di prova vuoto. Da un checkout con le dipendenze installate esegui `npx --no-install playwright install chromium --only-shell`, poi `.\windows\test-install.ps1 -Setup (Resolve-Path build\windows\Mantis-2.0-Setup-x64.exe)` in PowerShell. Il test controlla il pacchetto installato, usa un circuito HTTP sintetico sul loopback e conserva i dati di prova dopo la disinstallazione. Per ripetere il collaudo di un eseguibile già costruito, avvia il workflow sul ramo Windows indicando in `installer_run` l’ID della run che ha pubblicato l’artefatto. Il collaudo su Windows 10 e 11 x64 offline può leggere da un supporto esterno lo script e i moduli di prova. La VM Windows 10 esegue Chromium aggiornato dal supporto di prova. La VM Windows 11 usa Edge di sistema con il driver Playwright compatibile, selezionato tramite `MANTIS_TEST_BROWSER`. Il laboratorio Windows x86 del programma originale ha un proprio disco e una procedura distinta.

## Collaudo della versione 2.0.2

L’[installer verificato](https://github.com/GianmarcoRuffi/mantis-old/actions/runs/44510814451/artifacts/14523406047) pesa 132.962.576 byte. SHA-256 dell’eseguibile estratto: `873adcafb7262df506b144dfcebb85fa85b4ee856c82302499c119bb9e34461e`. La compilazione e il test dell’installer sono registrati nel [job Windows Server 2022](https://github.com/GianmarcoRuffi/mantis-old/actions/runs/44510814451/job/135514286427).

| Desktop offline con account standard        | Browser provato     | Esito                                                                                              |
| ------------------------------------------- | ------------------- | -------------------------------------------------------------------------------------------------- |
| Windows 10 Enterprise LTSC x64, build 19044 | Chromium 158        | [Superato](https://github.com/GianmarcoRuffi/mantis-old/actions/runs/44513905610/job/135524856823) |
| Windows 11 Enterprise LTSC x64, build 26100 | Edge 122.0.2365.106 | [Superato](https://github.com/GianmarcoRuffi/mantis-old/actions/runs/44510814451/job/135516275897) |

Il [test iniziale di Windows 10 con Edge 92](https://github.com/GianmarcoRuffi/mantis-old/actions/runs/44510814451/job/135516275854) si è fermato dopo l’inserimento del risultato. Usare un browser che soddisfi i [requisiti di Next.js](https://nextjs.org/docs/app/getting-started/installation#system-requirements).

Le prove includono prima installazione, porta occupata, doppio avvio, aggiornamento di uno SQLite con lo schema della 2.0.1, ripristino, torneo Swiss, PDF, reinvio al circuito di prova e disinstallazione. L’eseguibile è distribuito senza firma Authenticode. La [2.0.1](https://github.com/GianmarcoRuffi/mantis-old/actions/runs/44495913697/artifacts/14514264848) resta disponibile per PC con Edge 92. Un archivio già migrato dalla 2.0.2 richiede il backup precedente per riaprire la 2.0.1.
