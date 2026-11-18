# Laboratorio Windows per Mantis originale

Eseguire i comandi dalla directory `mantis-clone`. Dati, dischi e download sono
in `.legacy-local/windows-lab/`, esclusa da Git. Non pubblicare export originali.
Il laboratorio non modifica i database dell'app web.

## Preparazione

Richiede QEMU/KVM, xorriso, mtools e dosfstools. Gli strumenti possono essere
installati dal gestore pacchetti; sono riconosciuti anche sotto
`.legacy-local/windows-lab/tools/usr/bin` (pacchetti estratti localmente).

```sh
python3 scripts/legacy-vm.py doctor
python3 scripts/legacy-vm.py prepare
python3 scripts/legacy-vm.py start --setup
```

`prepare` scarica Windows 10 Enterprise LTSC 2021 Evaluation x86 EN-US da
Microsoft e verifica SHA-256. `--iso /percorso/file.iso` usa una copia locale
con lo stesso hash. Servono circa 4 GB per l'ISO e spazio per il disco dinamico.

Nella finestra installare Windows sul disco da 40 GB (2 CPU, 3 GB RAM): mantenere
English (United States), scegliere la prima voce `Windows 10 Enterprise LTSC
Evaluation` (non la variante N), accettare i termini, selezionare installazione
personalizzata sul disco vuoto da 40 GB e creare un account locale.
Inserire un product key solo se Microsoft lo richiede per l'attivazione Evaluation.
L'accettazione delle condizioni di licenza resta all'utente. In questa fase la
rete NAT serve esclusivamente per installazione e attivazione. Non caricare dati
Mantis. Dopo il primo avvio impostare regione italiana e fuso Europe/Rome.
Da prompt amministratore abilitare .NET 3.5 usando la lettera del DVD:

```bat
DISM /Online /Enable-Feature /FeatureName:NetFx3 /All /LimitAccess /Source:D:\sources\sxs
```

Registrare edizione/build (`winver`), attivazione e scadenza (`slmgr /xpr`).
La Evaluation dura 90 giorni: non alterare l'orologio per prolungarla.
Spegnere Windows dal menu Start e attendere la chiusura della finestra.

```sh
python3 scripts/legacy-vm.py prepare --seal
python3 scripts/legacy-vm.py start
```

La sigillatura crea la ISO dei dati originali e rende immutabile il disco base.
Da questo punto la VM non ha scheda di rete (`-nic none`). Non ci sono porte,
cartelle host, clipboard o dispositivi USB condivisi. Usare solo `start` per
lavorare sui dati; `start --setup` viene rifiutato dopo la sigillatura.

## Primo avvio offline

Copiare tutta la cartella Mantis dal CD in `C:\Mantis` e togliere l'attributo
sola lettura dai file copiati, incluso il MDB. Conservare una copia dei config.
Nel solo `C:\Mantis\Mantis.exe.config`, preservando le altre sezioni XML,
aggiungere sotto `<configuration>`:

```xml
<startup><supportedRuntime version="v2.0.50727" /></startup>
```

L'EXE originale è .NET 1.1 AnyCPU; questa configurazione prova il CLR 2 incluso
in .NET 3.5 con Jet 4 a 32 bit. Non è una ricostruzione del CLR 1.1 storico.
Avviare `Mantis.exe` dalla directory `C:\Mantis`. Se non funziona, conservare
l'errore e interrompere: non sostituire provider o eseguibile. Registrare nel
volume EXPORTS build, runtime scelto, lingua e data di scadenza Windows.

## Consultazione ed export

Il MDB contiene 107 tornei. Iniziare dai tornei 132 (10 giocatori, 4 round) e
134 (7 giocatori, 3 round, con BYE). Identificare i nomi usando le fixture e le
mappe private già presenti nella directory `.legacy-local`.

Esportare dal menu originale XML e HTML, includendo classifiche e abbinamenti.
Mantis salva nelle cartelle `XMLExport` e `HTMLExport` accanto all'EXE e può
sovrascrivere i file: copiare subito ogni risultato sul volume EXPORTS in una
cartella distinta per torneo e round. Salvare anche screenshot e note del runtime.
Per ripetere da una base pulita: raccogliere prima gli export, poi usare `reset`.

```sh
python3 scripts/legacy-vm.py stop
# Attendere lo spegnimento completo prima del comando seguente.
python3 scripts/legacy-vm.py collect
python3 scripts/legacy-vm.py reset
```

`collect` estrae il disco FAT da 1 GB senza montaggi privilegiati, verifica che
i sorgenti siano invariati e produce un manifest degli export. `reset` elimina
solo il disco differenziale: al prossimo avvio ripetere la copia e il config.
Non avviare manualmente QEMU in parallelo sui medesimi dischi. Se QEMU termina
in modo anomalo, verificare che il processo nel file `qemu.pid` sia terminato
prima di rimuovere un eventuale `monitor.sock` residuo.

## Confronto e accettazione

Per ciascuno dei due tornei usare `npm run legacy:reference -- template`,
trascrivere i valori autentici mantenendo ordine, ranghi ripetuti e punti,
poi usare `npm run legacy:reference -- import` con la directory degli export.
Consultare `npm run legacy:reference --` per la sintassi completa.
Le identità vanno convertite attraverso le mappe private: niente nomi originali
nei riferimenti versionati. Eseguire `npm run test:legacy` e
`npm run test:legacy:ui`; documentare le differenze senza correggere i riferimenti
per ottenere artificialmente PASS.

Accettazione: apertura reale del MDB, sette round esportati in XML/HTML,
BYE verificati, nessuna scheda di rete, hash originali invariati, raccolta e
ripristino funzionanti, confronti non più bloccati dalla mancanza dei riferimenti.

Fonti: [ISO/hash Microsoft](https://download.microsoft.com/download/c/1/1/c11d2ca5-967c-45c0-bc7d-2d9ca3f1fe07/Windows10Enterprise22H2HashValues.pdf),
[.NET 3.5](https://learn.microsoft.com/en-us/dotnet/framework/install/dotnet-35-windows),
[QEMU](https://www.qemu.org/docs/master/system/invocation.html).
