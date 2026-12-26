# Control Room – collaudo migrazione Cloudflare

Versione dimostrativa isolata. Non pubblicare né modificare il servizio IA esistente.
Deriva dalla versione principale del 23 dicembre 2026 (commit 689f891).
Il generatore conserva la navigazione interna originale e lo stile, con pagine segnaposto per le cinque app collegate; rimuove l'avvio di Firebase, i moduli IA e i form. Non usa dati, token, account, notifiche o chiamate OpenAI reali. Non è la versione funzionale da vendere.

## Preparazione
Da radice del repository, con Node.js disponibile: `node cloudflare-pilot/build.mjs`.
La cartella generata è esclusa da Git. Per ripetere usare una copia pulita del repository o rimuovere esclusivamente la cartella generata dopo aver verificato il percorso.
Il build deve fallire se cambia lo script di navigazione originale: riesaminare il codice anziché aggirare il controllo.

## Pubblicazione futura (NON eseguita)
Solo dopo autorizzazione esplicita e verifica dell'account Cloudflare e del nome Worker: configurare un progetto separato con directory root del repository, comando build sopra e comando deploy `npx wrangler deploy --config cloudflare-pilot/wrangler.jsonc`. Verificare che il Worker di test non esista già o appartenga al collaudo. Non utilizzare il Worker IA. L'anteprima non è una protezione commerciale e contiene solo dati fittizi. Nessun segreto o codice del backend deve trovarsi in dist.

## Verifiche prima della migrazione reale
- Pubblicazione e navigazione tra pagine dimostrative su unico dominio.
- Verificare gli header di sicurezza sul sito realmente pubblicato e 404 per backend, configurazioni e repository.
- Progetto Firebase e account di prova separati, regole di accesso, origini autorizzate e sincronizzazione.
- Migrare una PWA per volta: esportare e verificare i dati locali prima del cambio indirizzo.
- CORS e autorizzazioni IA da verificare su un servizio separato; nessun costo OpenAI nel collaudo statico.
- Solo dopo collaudo funzionale e backup indipendente, concordare cambio URL ufficiali e privatizzazione dei repository.

## Test locali
Dopo il build: `python cloudflare-pilot/smoke-test.py --static-only` verifica le sette pagine, i file referenziati, gli header locali e l'assenza dei percorsi riservati. Per la prova visuale/interattiva installare Playwright e Chromium in ambiente di collaudo, quindi eseguire lo stesso comando senza `--static-only` (opzionalmente impostare CHROMIUM_PATH al browser di test). Gli header sono simulati dal server locale; verificare quelli effettivi sul sito Cloudflare prima di procedere.

## Registro di avanzamento — 23/12/2026

**Obiettivo:** preservare il codice dell'ecosistema, passando gradualmente a repository privati e a Cloudflare per la pubblicazione, senza interrompere le app esistenti. Separare in seguito le funzionalità riservate sul server; il codice consegnato al browser resta ispezionabile.

### Fatto
- Analisi dei repository esistenti: pubblici al momento dell'analisi; nessuna modifica alle visibilità o alle applicazioni ufficiali.
- Ramo di sicurezza ControlRoom: `backup-prima-migrazione-cloudflare-20261223`, commit originale `689f891201fabadcf6465643a3b41abc89694619`. È un riferimento sul medesimo repository, non un backup indipendente dei dati.
- Ramo di collaudo: `test/migrazione-cloudflare-20261223`, commit di preparazione `b022eafa93acb0a57459ce1f221182da52d7b879`. Build con elenco limitato di file statici e navigazione originale verso cinque pagine fittizie.
- Controlli locali riusciti: 7 pagine e i relativi asset, nessun riferimento esterno nelle pagine, 7 percorsi server/configurazione restituiscono 404, verifica sintattica dei due JavaScript. Header di sicurezza simulati localmente.
- Controllo visuale/interattivo non completato: Chromium locale non si avvia; non dichiarato superato.
- Dal pannello Cloudflare: confermata la presenza del Worker IA esistente e del database D1. La pagina Workers & Pages mostra il limite gratuito di 100.000 richieste al giorno. Non è stato attivato alcun abbonamento nuovo né creato un nuovo Worker.
- Nessun deploy del pilot. Nessuna modifica a Firebase, OpenAI, Worker IA, configurazione dei domini o branch principale.

### Punto di ripresa
Da PC, entrare in Cloudflare Dashboard con l'account abituale. Aprire **Compute → Workers & Pages**. Siamo arrivati alla pagina con il pulsante blu **+ Create application**. Il prossimo passo è aprire la procedura di creazione del Worker separato `controlroom-pilot`. Non aprire la configurazione di `controlroom-ai`, non premere Upgrade, non modificare l'app IA. Verificare che il nome del nuovo Worker non sia già in uso e selezionare esclusivamente il ramo di test (non main). Prima di attivare il deploy verificare le impostazioni del nuovo Worker e il comando di build/deploy riportato sopra.

Dopo il deploy del pilot: verificare su URL di prova la grafica su PC e telefono, la navigazione interna, le risposte 404 per file backend e gli header reali. Il pilot non è una versione funzionale né una protezione commerciale già attiva. Le migrazioni reali, i backup indipendenti, i test di accesso e la privatizzazione dei repository restano da fare.

**Spesa aggiuntiva sostenuta in questa fase:** 0 €.

## Registro di avanzamento — 26/12/2026

- Creato il Worker separato `controlroom-pilot` dall'esempio Hello World, senza Cloudflare Access per questa sola dimostrazione pubblica con dati fittizi. Il pannello mostra la pubblicazione Dashboard Template delle 12:29 UTC (13:29 italiane).
- Collegato il repository `CentrodiControllo/ControlRoom` al Worker di prova; l'amministratore conferma di aver impostato quale Production branch esclusivamente `test/migrazione-cloudflare-20261223`. Build command `node cloudflare-pilot/build.mjs`, deploy command `npx wrangler deploy --config cloudflare-pilot/wrangler.jsonc`, root `/`, preview build disabilitate; nessun segreto del servizio IA richiesto. Configurazione Cloudflare riferita dall'amministratore; da verificare nei log della build.
- Questo commit di sola documentazione, autorizzato dall'amministratore, serve a innescare la build del ramo di prova. Il risultato del deploy non è ancora verificato. Non cambia il codice del pilot, il branch principale, la visibilità del repository, il Worker IA o i servizi Firebase/OpenAI.
- Passo successivo: verificare esito della build e versione pubblicata. Effettuare i controlli funzionali della demo, header e percorsi esclusi prima di pianificare una migrazione reale. Nessuna attivazione di piani a pagamento richiesta.
