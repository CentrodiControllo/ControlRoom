from pathlib import Path
from playwright.sync_api import sync_playwright
import re
root=Path(__file__).resolve().parents[1]
html=(root/'index.html').read_text()
css=(root/'controlroom.css').read_text()
html=re.sub(r'<script\b[^>]*>.*?</script>','',html,flags=re.S)
html=re.sub(r'<link[^>]*rel="stylesheet"[^>]*>','<style>'+css+'</style>',html,count=1)
with sync_playwright() as pw:
    browser=pw.chromium.launch(args=['--no-sandbox'])
    for width,height in [(320,640),(360,740),(412,915),(690,820),(1366,768),(740,360)]:
        page=browser.new_page(viewport=dict(width=width,height=height))
        page.set_content(html)
        page.evaluate("""() => {
          document.querySelector('#ai-dialog').showModal();
          for(const id of ['ai-planned','ai-spent','ai-remaining'])document.getElementById(id).textContent='1.234,123456 USD';
          document.querySelector('#ai-close').onclick=()=>document.querySelector('#ai-dialog').close();
        }""")
        for view in ['usage','admin']:
            page.evaluate("""view=>{
              document.querySelector('#ai-usage-view').hidden=view!=='usage';
              document.querySelector('#ai-admin-view').hidden=view!=='admin';
              document.querySelector('#ai-admin-content').hidden=false;
              if(view==='admin') {
                const controls=document.querySelector('#ai-people-controls');
                controls.innerHTML=Array.from({length:6},()=>'<div class="ai-admin-item"><div class="ai-item-description"><strong>Amministratore ControlRoom</strong><small>Abilitato · Nessun limite individuale</small></div><div class="ai-item-actions"><button>Modifica</button><button>Disabilita</button></div></div>').join('');
              }
              document.querySelector('#ai-scroll').scrollTop=0;
            }""",view)
            close=page.locator('#ai-close').bounding_box()
            assert close['y']>=0 and close['y']+close['height']<=height, (width,height,view,close)
            assert page.evaluate("""() => {
             const h=document.querySelector('.ai-titlebar h2').getBoundingClientRect(), b=document.querySelector('#ai-close').getBoundingClientRect();
             return h.right<=b.left || h.bottom<=b.top;
            }"""),(width,height,view,'title overlaps button')
            data=page.evaluate("""() => {let s=document.querySelector('#ai-scroll');s.scrollTop=s.scrollHeight;return [s.scrollTop,s.clientHeight,s.scrollWidth,s.clientWidth]}""")
            assert data[0]>0,(width,height,view,data)
            assert data[2]<=data[3]+1,(width,height,view,'horizontal overflow',data)
            assert page.locator('#ai-close').bounding_box()==close,(width,height,view,'header moved')
            if width==360 and view=='admin':page.screenshot(path='/tmp/ai-layout-mobile.png')
        page.locator('#ai-close').click()
        assert not page.locator('#ai-dialog').evaluate('(d)=>d.open')
        print('PASS',width,height)
        page.close()
    browser.close()
