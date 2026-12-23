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
