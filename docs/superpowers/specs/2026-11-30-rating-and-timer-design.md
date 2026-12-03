# Invio classifica e timer commutabile

## Intento

Rendere affidabile l'invio della classifica nell'app Windows anche quando
`RATING_SERVICE_URL` non è configurato esplicitamente e permettere allo staff di
passare dalla gestione torneo al timer grande senza perdere il conto alla
rovescia. Il tempo deve poter essere modificato dopo l'avvio.

## Approcci considerati

- **Classifica:** impostare nel launcher Windows il valore predefinito già usato
  per la classifica; in alternativa rendere la server action indipendente dalla
  configurazione del launcher. Si sceglie il launcher: carica l'URL configurato
  dall'organizzatore o assegna il servizio predefinito prima di avviare Next,
  mantenendo l'azione server esplicita sugli errori.
- **Timer:** mantenere la navigazione a pagina singola, aprire popup/finestra
  secondaria o introdurre schede interne. Si scelgono le schede interne Mantis:
  una scheda Torneo e una Timer, senza popup, badge interattivi o browser esterno.
  La navigazione tra le due viste conserva il timer condiviso. Nella vista Timer
  il conteggio grande apre un editor compatto in linea.

## Obiettivi e limiti

- Allineare il valore URL passato da `windows/start.mjs` al fallback già usato
  dalla navigazione Classifica.
- Consentire l'avvio del timer e il cambio tra vista Timer e torneo senza
  azzerare o riavviare il conto alla rovescia.
- Rendere modificabile la durata attiva direttamente nella vista Timer,
  rispettando il limite corrente di 1–240 minuti.
- Non cambiare autenticazione, formato payload o logica di revisione del servizio
  rating; non introdurre popup o link a browser esterni.
- Non modificare la formula o i dati dei giocatori reali.

## Verifica

- Aggiungere una regressione automatizzata per il fallback URL del launcher e
  verificare l'invio con un endpoint simulato senza dipendere da credenziali.
- Eseguire i test rating e timer esistenti, con casi mirati per modifica del
  tempo e passaggio tra le schede.
- Collaudare il pacchetto in una VM Windows 10. Il gate Windows esistente è
  offline e verifica installazione/avvio/chiusura; il test del servizio reale
  richiede quindi una prova distinta con fixture sintetiche e token configurato.
- Su autorizzazione già concessa, inviare al servizio reale un unico torneo e
  giocatori sintetici con identificatori univoci e nome di test. Il servizio non
  espone un endpoint di eliminazione: la fixture potrà rimanere pubblica e la
  sua rimozione richiederà l'amministratore della classifica.
