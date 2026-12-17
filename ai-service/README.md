# Control Room AI — servizio centrale, fase tecnica 1

Stato: codice di collaudo, non distribuito. 17/12/2026. Non contiene chiavi, utenti reali né ID database. Nessun servizio a pagamento attivato. Non cambiare le app esistenti prima del collaudo del servizio.

## Architettura
Cloudflare Workers Free + database D1 separato per i soli metadati economici. Firebase resta il gestore degli accessi e dei dati delle applicazioni. Il Worker verifica la firma RS256 dei token Firebase con i certificati Google, audience, issuer e scadenza, e associa ciascun UID **insieme al progetto** a una persona e a un'app autorizzata. Non identifica gli utenti per email. Control Room e ProblemSolving usano lo stesso progetto, ma la lettura amministrativa richiede anche il UID amministratore configurato sul server.

- Fitness: fitnessroom-aae40
- Quality Library: qualitylibrary-d26fc
- Problem Solving e Control Room: centrodicontrollo-388ee

Il server non salva testo delle richieste o risposte, credenziali, indirizzi email o documenti. Le tabelle contengono identificatori Firebase, etichette scelte dall'amministratore, autorizzazioni e contabilità. Nessun dato aziendale riservato o sanitario deve essere inviato. OpenAI riceve esclusivamente testo esplicitamente inviato dall'app, con store:false; ciò non equivale a zero retention per il fornitore. Nessuna ricerca web, immagini, audio, allegati o strumenti esterni abilitati in questa fase.

## File
- worker.mjs: HTTP API, verifica identità, allowlist, chiamata testuale, contabilità e riepilogo.
- schema.sql: tabelle, autorizzazioni, riserva atomica tramite trigger sul singolo INSERT, limite giornaliero 250 richieste/persona, blocco globale se un costo eccede la riserva.
- test.mjs: collaudo Node SQLite e richieste simulate; nessun invio a OpenAI.
- wrangler.example.jsonc: configurazione esemplificativa, non pubblicabile senza ID D1 e verifica.
- .gitignore: esclusione configurazioni e segreti locali.

## API
POST /v1/text: Bearer Firebase ID token, JSON {app,model,text,requestId}. app: fitness, library, problem-solving. requestId univoco e stabile per la singola operazione; non ripetere una richiesta con un nuovo ID se esito incerto. modello predefinito gpt-6-luna. Massimo 12.000 byte di testo, 1.200 token di risposta compreso ragionamento. Risposta: id, text, model, status, usage. Le app devono gestire service_not_configured, budget_exhausted, user_budget_exhausted, daily_limit, request_uncertain e duplicate_request senza bloccare le funzionalità normali.
GET /v1/admin/usage?month=AAAA-MM: Bearer del progetto Control Room e UID amministratore; totali, persone, applicazioni, modelli e giornate del mese. Nessun dato di contenuto.
GET /v1/admin/config e POST /v1/admin/config: stessa autenticazione amministrativa; lettura configurazione, azioni settings/person/app/permission. Importi operativi in centesimi USD, convertiti in nanodollari sul server. L'interruttore globale non è abilitabile finché il runtime OpenAI non è configurato. La app determina il progetto Firebase; non è possibile assegnare lo stesso UID della stessa app a persone diverse, anche su modelli diversi. Nessuna cancellazione dello storico.

## Budget e sicurezza
Due interruttori: AI_LIVE=false e settings.enabled=0 all'inizio. Nessun utente, app o modello effettivamente autorizzato nel DB iniziale, budget operativo USD = 0. Budget EUR previsto = 5,00 €; NON è un limite applicato fino alla configurazione.
Il budget applicato è in nanodollari interi (USD x 1 miliardo). L'amministratore deve stabilire una soglia USD prudenziale inferiore al corrispettivo dei 5 euro compresi eventuali imposte, cambio e margine. Il budget lato OpenAI deve essere configurato separatamente con hard limit, ricarica automatica disattivata e chiave dedicata solo a questo servizio. Nessun limite del fornitore garantisce un tetto esatto al centesimo.
Le tariffe standard di breve contesto (USD per milione: Luna 0.10/0.50; Terra 1/5; Sol 2/10; Astra 8/40; input/output) devono essere verificate immediatamente prima dell'attivazione e dopo variazioni di listino. L'accounting usa tariffe piene senza sconto cache. Non è una fattura.
Riserva prudenziale di 32.768 token input e 1.200 output, verificata atomica con tutte le richieste già contabilizzate o pendenti. Se costo/token mancano o il provider non risponde, riserva trattenuta e niente retry automatico. Se costo maggiore della previsione, servizio fermato. Il mese di contabilità è UTC; le riserve ancora pendenti dei mesi precedenti riducono il budget disponibile. Risolvere manualmente eventuali esiti incerti solo confrontando i dati reali del fornitore. Il conteggio per richiesta e il ciclo mensile non equivalgono alla fatturazione ufficiale.
Verifica autorizzazioni su ogni prenotazione; revoca DB immediata sulle nuove richieste, non revoca token Firebase già emessi (durata limitata). L'origine GitHub Pages è condivisa: CORS non è autorizzazione. Solo il progetto e l'identità autenticata abilitati su quell'app permettono l'uso.
Limiti Cloudflare Free, CPU e D1 devono essere verificati nell'ambiente reale. Se D1 non è disponibile il servizio fallisce chiuso prima di chiamare OpenAI; nessun passaggio automatico a un piano a pagamento. Non attivare log del corpo HTTP.

## Prossimi passi, non ancora eseguiti
1. Creare un account Cloudflare Free, Worker e D1 separato senza piano a pagamento.
2. Verificare che runtime, limiti CPU, certificati Google e transazioni D1 funzionino con richieste simulate; applicare lo schema solo al nuovo DB. Non distribuire in produzione finché i test non passano.
3. L'UID amministratore (identificativo non segreto, già presente nel client Control Room) è impostato in ADMIN_UID_CONFIG nella configurazione Wrangler; il Worker verifica sempre progetto, firma e UID del token Firebase. Configurare chiave API dedicata come segreto OPENAI_API_KEY soltanto dopo approvazione del conto OpenAI e impostazione limiti; mai in GitHub o chat. Lasciare AI_LIVE=false.
4. Gestione amministrativa protetta e collegamento GET usage alla dashboard implementati e testati in simulazione. Da collaudare i comandi amministrativi distribuiti e definire politica cambio/imposte e riconciliazione fattura.
5. Autorizzare utenti e modelli in modo esplicito, approvare una prova minima a pagamento, poi abilitare il servizio.
6. Integrare una app alla volta attraverso il client autenticato, senza modificare i dati esistenti. Fase immagini separata, non implementata.
7. Collaudare CPU Free, isolamento tra gli account, identificativi simultanei, dati di billing e superamento del limite, da PC/mobile con i veri account.

## Aggiornamento pannello amministrativo
17/12/2026 — In Control Room: Gestione IA → Impostazioni IA. Budget previsto EUR e limite operativo USD, abilitazione globale sotto controllo del runtime, attivazione/revoca app e persone, limiti individuali, associazione UID Firebase per app e modello. L'UID deve provenire dall'account reale, non da un nome o email. Nessuna chiamata OpenAI da queste operazioni. Gli avvisi di consumo sono visuali nel pannello (60%, 80%, 100%); notifiche esterne non implementate. Il pannello non crea account Firebase e non modifica i dati delle app. Test locali SQLite e DOM simulato passati, non sostituiscono il collaudo live D1 e browser.

## Collaudo amministrativo
Il pulsante Esegui collaudo IA invia un prompt fisso non personale a GPT-6 Luna tramite POST /v1/admin/test, riservando e contabilizzando come normale richiesta. Richiede amministratore verificato, runtime configurato, servizio abilitato, budget e utente abilitato. L'app tecnica controlroom-test non è utilizzabile dagli altri client, non abilita app reali. Riutilizza un'associazione univoca dell'amministratore, altrimenti crea un record amministrativo stabile, senza modificare persone esistenti. Il nome è modificabile in Impostazioni IA. Nessun retry automatico. Il costo stimato è mostrato con sei decimali; i report possono arrotondarlo a zero centesimi.
