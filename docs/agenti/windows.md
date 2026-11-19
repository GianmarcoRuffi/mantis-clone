# Distribuzione Windows

La versione desktop usa la linea SQLite del repository. Il [workflow](../../../.github/workflows/windows-distribution.yml) compila su Windows x64 da un checkout pulito, con Node ufficiale 22.23.4 x64 e Inno Setup 6. Da `mantis-clone` esegui `npm ci` e `npm run package:windows`. Se Inno è in un percorso personalizzato, imposta `ISCC` al percorso completo di `ISCC.exe`. Il risultato è `build/windows/Mantis-2.0-Setup-x64.exe`. Il workflow verifica l’installer prima di allegarlo.

[package.mjs](../../windows/package.mjs) prepara Next standalone, Prisma e le risorse PDF. [Launcher.cs](../../windows/Launcher.cs) gestisce l’istanza per sessione, il browser e l’arresto dalla tray. [start.mjs](../../windows/start.mjs) assegna una porta di loopback, legge la configurazione dell’organizzatore e attende la dashboard. [database.mjs](../../windows/database.mjs) verifica la storia delle migrazioni e prepara il backup prima dell’aggiornamento. I percorsi dati e il ripristino sono descritti nel [README](../../README.md#mantis-su-windows).

Per collaudare l’artefatto usa un account Windows di prova vuoto. Da un checkout con le dipendenze installate esegui `npx --no-install playwright install chromium --only-shell`, poi `.\windows\test-install.ps1 -Setup (Resolve-Path build\windows\Mantis-2.0-Setup-x64.exe)` in PowerShell. Il test controlla il pacchetto installato, usa un circuito HTTP sintetico sul loopback e conserva i dati di prova dopo la disinstallazione. Per ripetere il collaudo di un eseguibile già costruito, avvia il workflow sul ramo Windows indicando in `installer_run` l’ID della run che ha pubblicato l’artefatto. Il collaudo su Windows 10 e 11 x64 offline può leggere da un supporto esterno lo script e i moduli di prova. Le VM usano Microsoft Edge già presente in Windows (percorso selezionato con `MANTIS_TEST_BROWSER`). Il supporto di collaudo contiene il driver Playwright fissato per le API di Edge LTSC. Il laboratorio Windows x86 del programma originale ha un proprio disco e una procedura distinta.


## Collaudo della versione 2.0.1

L’[installer verificato](https://github.com/GianmarcoRuffi/mantis-old/actions/runs/44495913697/artifacts/14514264848) pesa 65.428.578 byte. SHA-256 dell’eseguibile estratto: `0a3f5a598fb0665ebf5b74224af0228d6b74214904d40cbb946358188097d80a`. La compilazione e il primo test sull’artefatto installato sono registrati nel [job Windows Server 2022](https://github.com/GianmarcoRuffi/mantis-old/actions/runs/44495913697/job/135462915475).

| Desktop offline con account standard | Browser provato | Esito |
|---|---|---|
| Windows 10 Enterprise LTSC x64, build 19044 | Edge 92.0.902.67 | Superato. Il launcher apre Edge quando il gestore HTTP è Internet Explorer. |
| Windows 11 Enterprise LTSC x64, build 26100 | Edge 122.0.2365.106 | Superato. |

Le prove locali del 19 novembre 2026 hanno incluso prima installazione, porta occupata, doppio avvio, creazione iscritti e torneo Swiss, risultato, entrambi i PDF, pubblicazione esplicita e retry verso un servizio di prova, persistenza, aggiornamento, backup prima di una migrazione fallita, ripristino e disinstallazione. Lo stesso eseguibile ha superato la [ripetizione automatica su entrambe le VM Windows](https://github.com/GianmarcoRuffi/mantis-old/actions/runs/44500876550). La versione è distribuita senza firma Authenticode.
