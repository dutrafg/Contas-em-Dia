"""Auditoria do build real em Chromium. Banco isolado pelo contexto do navegador."""
from pathlib import Path
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from threading import Thread
import json, time, os
from playwright.sync_api import sync_playwright, expect
ROOT=Path.cwd()
OUT=ROOT/'evidencias-visuais'
OUT.mkdir(exist_ok=True)
base={'path':str(ROOT/'dist')}
class Handler(SimpleHTTPRequestHandler):
    def __init__(self,*a,**kw): super().__init__(*a,directory=base['path'],**kw)
    def log_message(self,*a): pass
    def end_headers(self): self.send_header('Cache-Control','no-cache');super().end_headers()
server=ThreadingHTTPServer(('127.0.0.1',4175),Handler)
Thread(target=server.serve_forever,daemon=True).start()
url='http://127.0.0.1:4175/'
result={}
def nav(p,n):
    if p.viewport_size['width']<768:
        if n=='Configurações': p.get_by_role('button',name='Abrir configurações').click()
        else: p.get_by_role('navigation',name='Navegação inferior').get_by_role('button',name=n,exact=True).click()
    else: p.locator('aside').get_by_role('button',name=n,exact=True).click()
    expect(p.locator('h1')).to_have_text(n)
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.environ.get('PLAYWRIGHT_CHROMIUM_EXECUTABLE','/tmp/chromium'),args=['--no-sandbox'])
    ctx=browser.new_context(viewport={'width':1366,'height':800})
    p=ctx.new_page()
    errors=[];p.on('pageerror',lambda e:errors.append(str(e)))
    p.clock.set_fixed_time(__import__('datetime').datetime(2027,1,26,12))
    p.goto(url);expect(p.get_by_text('Saldo livre para gastar',exact=True)).to_be_visible()
    # Real diagnostic downloads from each mode
    nav(p,'Configurações')
    reports={}
    for mode in ['Rápido','Completo','Auditoria']:
        p.get_by_role('button',name=mode,exact=True).click()
        expect(p.get_by_role('button',name=mode,exact=True)).to_be_enabled(timeout=30000)
        with p.expect_download() as down: p.get_by_role('button',name='Exportar JSON',exact=True).click()
        reports[mode]=json.loads(Path(down.value.path()).read_text())
    result['diagnosticos']=reports
    # Themes by actual DOM state; separate screenshots.
    widths=[320,360,390,412,768,1024,1366,1920]; screens=['Início','Registros','Cartões','Investimentos','Estatística','Configurações']
    visual=[]
    for theme,label in [('light','Claro'),('dark','Escuro')]:
        nav(p,'Configurações');p.get_by_role('radio',name=label,exact=True).click();expect(p.locator('html')).to_have_attribute('data-theme',theme)
        for w in widths:
            p.set_viewport_size({'width':w,'height':844 if w<768 else 900})
            for screen in screens:
                nav(p,screen)
                # wait for lazy-loaded statistics
                if screen=='Estatística': expect(p.get_by_role('button',name='Estatísticas e gráficos')).to_be_visible()
                observed=p.evaluate("""()=>({theme:document.documentElement.dataset.theme,viewport:innerWidth,scroll:document.documentElement.scrollWidth,overflow:[...document.querySelectorAll('main input,main button,main select,main h2,main p')].filter(e=>e.getBoundingClientRect().width>0 && (e.getBoundingClientRect().right>innerWidth+2 || e.getBoundingClientRect().left < -2)).slice(0,6).map(e=>e.textContent.slice(0,50))})""")
                if w in (390,768,1366):
                    name=f'{theme}-{w}-{screens.index(screen)+1}.png';p.screenshot(path=str(OUT/name),full_page=True);observed['captura']=name
                observed['tela']=screen;observed['status']='PASS' if observed['scroll']<=w+1 and not observed['overflow'] and observed['theme']==theme else 'FAIL';visual.append(observed)
    result['visual']=visual
    result['errosConsole']=errors
    result['navegacao']=p.evaluate("()=>({nav:performance.getEntriesByType('navigation').map(e=>({domContentLoaded:e.domContentLoadedEventEnd,load:e.loadEventEnd})),memory:performance.memory?.usedJSHeapSize??null})")
    ctx.close()
    # Real R18 -> R23 upgrade, separate context and persistent record through UI.
    ctx=browser.new_context(viewport={'width':1366,'height':800})
    old=p=ctx.new_page();p.clock.set_fixed_time(__import__('datetime').datetime(2027,1,26,12))
    base['path']=str(ROOT.parent/'r18-dist')
    try:
        p.goto(url);expect(p.get_by_text('Saldo livre para gastar',exact=True)).to_be_visible()
        p.evaluate('()=>navigator.serviceWorker.ready');p.reload()
        nav(p,'Registros');p.get_by_role('button',name='Nova despesa',exact=True).click()
        d=p.get_by_role('dialog');d.get_by_label('Descrição').fill('Migração teste R18');d.get_by_label('Valor',exact=False).fill('100,00');d.locator('button[type=submit]').click();expect(d).to_have_count(0)
        base['path']=str(ROOT/'dist');p.evaluate('async()=>{await (await navigator.serviceWorker.getRegistration()).update()}')
        expect(p.get_by_role('button',name='Atualizar agora')).to_be_visible(timeout=25000)
        p.get_by_role('button',name='Atualizar agora').click();p.wait_for_load_state('domcontentloaded');expect(p.get_by_text('Saldo livre para gastar',exact=True)).to_be_visible(timeout=20000)
        nav(p,'Registros');expect(p.get_by_text('Migração teste R18',exact=True)).to_be_visible()
        rev=p.evaluate("""()=>new Promise((res,rej)=>{let q=indexedDB.open('ContasEmDia2027DB');q.onsuccess=()=>{let d=q.result;let r=d.transaction('metadados').objectStore('metadados').get('revisao_app');r.onsuccess=()=>{res(r.result?.valor);d.close()};};q.onerror=()=>rej(q.error)})""")
        assert rev=='R23',rev
        ctx.set_offline(True);p.reload();nav(p,'Registros');expect(p.get_by_text('Migração teste R18',exact=True)).to_be_visible()
        result['pwaAtualizacao']={'status':'PASS','revisao':rev,'observado':'Registro criado na interface R18 permaneceu após atualizar R23, recarregar offline e consultar.'}
    except Exception as e:
        result['pwaAtualizacao']={'status':'FAIL','observado':str(e)}
    ctx.close()
    browser.close()
Path('auditoria-browser-r23.json').write_text(json.dumps(result,ensure_ascii=False,indent=2))
server.shutdown()
