import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile, copyFile, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.dirname(here);
const out = path.join(here, 'dist');
const home = path.join(out, 'ControlRoom');
const original = await readFile(path.join(root, 'index.html'), 'utf8');
const scripts = [...original.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)];
const expectedNav = '72bb079dc0a02932ddfc890afc4461d0c9022d503e97308e1dbf79c0430fc368';
if (scripts.length !== 2 || createHash('sha256').update(scripts[0][1].replace(/\r\n/g, '\n')).digest('hex') !== expectedNav) {
  throw new Error('Il codice della navigazione è cambiato: riesaminare prima di generare il collaudo.');
}
if (await stat(out).then(() => true, e => e.code === 'ENOENT' ? false : Promise.reject(e))) {
  throw new Error('La cartella di output esiste già. Usare una nuova copia di lavoro o rimuovere soltanto dist dopo verifica.');
}
await mkdir(home, { recursive: true });
const html = original
  .replace('<title>ControlRoom</title>', '<title>ControlRoom – Collaudo isolato</title>')
  .replace(/<link\s+rel="manifest"[^>]*>/i, '')
  .replace(/<form\b[^>]*>[\s\S]*?<\/form>/gi, '<p>Funzione non disponibile nel collaudo isolato.</p>')
  .replace(scripts[0][0], '<script src="./navigation-pilot.js"></script>')
  .replace(scripts[1][0], '<script src="./demo.js"></script>')
  .replace('Connessione a Firebase in corso…', 'COLLAUDO ISOLATO · nessun dato reale')
  .replace('<button type="button" id="customize-controlroom">', '<button type="button" id="customize-controlroom" disabled>')
  .replace('<h1 id="controlroom-name">ControlRoom</h1>', '<h1 id="controlroom-name">ControlRoom – Collaudo</h1>');
if (/<script\b(?!\s+src="\.\/(?:navigation-pilot|demo)\.js")/i.test(html) || /<form\b/i.test(html)) throw new Error('Contenuto attivo inatteso.');
await writeFile(path.join(home, 'index.html'), html);
await writeFile(path.join(home, 'navigation-pilot.js'), scripts[0][1]);
await writeFile(path.join(home, 'demo.js'), `const el = id => document.getElementById(id);
el('today-label').textContent = 'Dati esclusivamente dimostrativi';
el('dashboard').hidden = false;
for (const key of ['due-overdue','due-today','due-week','tasks-todo','tasks-doing','tasks-test','tasks','cases']) {
  if(el(key+'-count')) el(key+'-count').textContent = '0';
  if(el(key+'-message')) el(key+'-message').textContent = 'Nessun dato reale — ambiente di prova';
}
`);
for (const name of ['controlroom.css','favicon-vetro-32.png','icona-vetro-192.png','icona-vetro-512.png']) {
  await copyFile(path.join(root, name), path.join(home, name));
}
const pages = {ToDoApp:'ToDo',AppProblemSolving:'Problem Solving',QualityLibrary:'Quality Library',FinanceRoom:'Finance Room',FitnessRoom:'Fitness Room'};
const page = (title, body) => `<!doctype html><html lang="it"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title}</title><style>body{font:18px system-ui;margin:32px;background:#edf7ef;color:#14352b} main{max-width:620px;margin:auto}a{display:inline-block;padding:12px;border:1px solid currentColor;border-radius:10px;color:inherit}</style></head><body><main><h1>${title}</h1>${body}</main></body></html>`;
for (const [dir, name] of Object.entries(pages)) {
  const sub = path.join(out, dir);
  await mkdir(sub);
  await writeFile(path.join(sub, 'index.html'), page(name+' – Collaudo', '<p>Pagina dimostrativa: nessun collegamento all’app ufficiale, nessun accesso ai dati.</p><a href="/ControlRoom/">Torna a Control Room</a>'));
}
await writeFile(path.join(out,'index.html'),page('Control Room – Collaudo', '<p>Ambiente isolato, destinato esclusivamente alla prova di pubblicazione e navigazione.</p><a href="/ControlRoom/">Apri Control Room</a>'));
await writeFile(path.join(out,'_headers'), `/*
  Content-Security-Policy: default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-src 'self'; frame-ancestors 'self'; connect-src 'none'; form-action 'none'; base-uri 'none'; object-src 'none'; worker-src 'none'
  X-Content-Type-Options: nosniff
  X-Frame-Options: SAMEORIGIN
  Referrer-Policy: no-referrer
  Cache-Control: no-store
  X-Robots-Tag: noindex, nofollow
`);
console.log('Collaudo isolato generato in cloudflare-pilot/dist: nessun servizio reale, nessun deploy.');
