# Brief frontend per la parità legacy

## Obiettivo

Ampliare le funzioni operative di Mantis 2.0 usando le schermate legacy come mappa delle informazioni e delle azioni, mantenendo layout, componenti, palette e interazioni moderne già presenti nell'app web.

## Utente e contesto

Utente principale: organizzatore o staff durante un evento dal vivo. Usa soprattutto roster, turno, risultati e classifica; deve vedere rapidamente stato dell'evento, round corrente, risultati mancanti e azioni disponibili. L'interfaccia è in italiano e può essere usata su laptop o display condiviso in negozio.

## Linee di progetto

- Organizzare la schermata torneo attorno a un contesto evento persistente e a sezioni raggiungibili senza perdere round/filtri.
- Dare priorità visiva ai risultati non inseriti e alla generazione del turno, lasciando le azioni di amministrazione in un menu secondario.
- Rendere esplicito lo stato read-only, il round consultato e le precondizioni non soddisfatte.
- Mostrare i dati anagrafici personali in un pannello separato e comunicarne l'ambito locale; non esporli nella classifica pubblica.
- Conservare conferme e riepiloghi per azioni che chiudono, annullano, rimuovono, importano o ripristinano dati.
- Supportare tastiera, etichette e stati accessibili, messaggi di validazione contestuali e layout leggibile senza affidarsi ai colori.

## Schermate di riferimento

Usare il [catalogo screenshot](README.md#schermate) per iscrizione, workspace torneo, classifica, abbinamenti, scheda giocatore, torneo nuovo/avanzato, archivio, timer, timer options, documenti, storico, draft e precondizione penalità. Per ogni replica annotare la differenza intenzionale fra il flusso e il vecchio layout.

## Prima tranche implementata in questo ramo

- Anagrafica estesa locale: flag locale, indirizzo, città, provincia/stato, CAP, nazione, data di nascita, sesso, telefoni e email.
- Inserimento e modifica dal registro giocatori e creazione rapida durante l'iscrizione al torneo.
- Validazione server della data civile e del valore sesso; campi vuoti persistiti come `NULL`.
- Payload della classifica remota resta selettivo: nome, cognome e identificatori già previsti, senza campi personali.
- Metadati evento locali (località, organizzatore, arbitri uno per riga) inseribili alla creazione e modificabili nel dettaglio; esclusi dalla classifica pubblica.

## Tranche successive

1. Roster: ricerca globale per CAP, stampa elenco e disposizione/assegnazione tavoli.
2. Dati UDE ufficiali del torneo, ulteriori opzioni avanzate e valori predefiniti.
3. Navigazione storico incontri e filtri classifica/allineamento delle azioni del round.
4. Timer con configurazione e avvisi; catalogo documenti e stampa.
5. Gestione pod/draft, penalità con precondizione arbitro e tavolo casuale.
6. Import/export file torneo e output HTML/XML con validazione e anteprima.
