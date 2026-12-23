"""Local test, with the same headers as the planned static deployment."""
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from urllib.request import urlopen
from urllib.error import HTTPError
import os
import sys
from html.parser import HTMLParser

root = Path(__file__).parent / 'dist'
headers = {}
for line in (root / '_headers').read_text().splitlines()[1:]:
    key, value = line.strip().split(':', 1)
    headers[key] = value.strip()
class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(root), **kwargs)
    def end_headers(self):
        for key, value in headers.items():
            self.send_header(key, value)
        super().end_headers()
    def log_message(self, *_):
        pass

server = ThreadingHTTPServer(('127.0.0.1', 0), Handler)
Thread(target=server.serve_forever, daemon=True).start()
base = f'http://127.0.0.1:{server.server_port}'
try:
    for prefix in ('ai-service/worker.mjs','ai-service/wrangler.jsonc','controlroom.js','ControlRoom/controlroom.js','ControlRoom/ai-admin.js','.git/config','cloudflare-pilot/wrangler.jsonc'):
        try:
            urlopen(f'{base}/{prefix}')
            raise AssertionError(f'File non consentito pubblicato: {prefix}')
        except HTTPError as e:
            assert e.code == 404, (prefix, e.code)
    class Links(HTMLParser):
        def __init__(self):
            super().__init__()
            self.refs = []
        def handle_starttag(self, tag, attrs):
            assert tag != 'form', 'Modulo attivo vietato nel pilot'
            for key, value in attrs:
                if key in ('href','src') and value:
                    if not value.startswith('#'):
                        self.refs.append(value)
                assert not key.startswith('on'), 'Handler inline vietato'
    from urllib.parse import urljoin
    for route in ['','ControlRoom/','ToDoApp/','AppProblemSolving/','QualityLibrary/','FinanceRoom/','FitnessRoom/']:
        with urlopen(f'{base}/{route}') as response:
            assert response.status == 200
            assert "connect-src 'none'" in response.headers['Content-Security-Policy']
            parser=Links()
            parser.feed(response.read().decode())
            for ref in parser.refs:
                target=urljoin(f'{base}/{route}',ref)
                assert target.startswith(base + '/'), target
                with urlopen(target) as asset:
                    assert asset.status == 200, target
    print('7 pagine e relativi asset raggiungibili; nessun riferimento esterno; 7 percorsi server/config restituiscono 404', flush=True)
    if '--static-only' in sys.argv:
        sys.exit(0)
    from playwright.sync_api import sync_playwright
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH') or None, args=['--no-sandbox'])
        for viewport in [{'width':1280,'height':800},{'width':390,'height':844}]:
            page = browser.new_page(viewport=viewport)
            errors, external = [], []
            page.on('pageerror', lambda e: errors.append(str(e)))
            page.on('request', lambda req: external.append(req.url) if not req.url.startswith(base + '/') else None)
            assert page.goto(base + '/ControlRoom/').status == 200
            assert 'COLLAUDO ISOLATO' in page.locator('#account-status').inner_text()
            assert page.locator('form').count() == 0
            assert page.locator('#dashboard').is_visible()
            for key, app in [('todo','ToDoApp'),('cases','AppProblemSolving'),('library','QualityLibrary'),('finance','FinanceRoom'),('fitness','FitnessRoom')]:
                page.locator('.app-tab--' + key).click()
                frame = page.frame_locator('#internal-view iframe')
                frame.get_by_text('Pagina dimostrativa:', exact=False).wait_for()
                assert '/' + app + '/' in page.locator('#internal-view iframe').get_attribute('src')
                frame.get_by_role('link', name='Torna a Control Room').click()
                page.locator('#internal-app').wait_for(state='hidden')
            assert not errors, errors
            assert not external, external
            page.close()
            print(f"{viewport['width']} px: cinque percorsi e ritorni, zero errori JS, zero richieste esterne")
        browser.close()
    print('7 percorsi backend/config non pubblicati: 404')
finally:
    server.shutdown()
