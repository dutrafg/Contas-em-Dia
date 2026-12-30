"""Comprova atualização PWA R90 -> R100 na mesma origem e sem limpar IndexedDB."""
import json, os, pathlib, threading, time
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from playwright.sync_api import sync_playwright, expect
root=pathlib.Path.cwd()
state={'dir':root.parent/'contas-r90-base-dist/dist'}
class Handler(SimpleHTTPRequestHandler):
    def __init__(self,*args,**kwargs): super().__init__(*args,directory=str(state['dir']),**kwargs)
    def log_message(self,*args): pass
    def end_headers(self): self.send_header('Cache-Control','no-store'); super().end_headers()
server=ThreadingHTTPServer(('127.0.0.1',4180),Handler)
threading.Thread(target=server.serve_forever,daemon=True).start()
res={'checks':[],'errors':[]}
def ck(name,ok,obs):
    res['checks'].append({'name':name,'status':'PASS' if ok else 'FAIL','observed':obs})
    if not ok: raise AssertionError(name)
try:
    with sync_playwright() as pw:
        b=pw.chromium.launch(executable_path=os.environ['PLAYWRIGHT_CHROMIUM_EXECUTABLE'],args=['--no-sandbox'])
        c=b.new_context(viewport={'width':1366,'height':768});p=c.new_page()
        p.clock.set_fixed_time(__import__('datetime').datetime(2027,1,26,15,0))
        p.on('pageerror',lambda e:res['errors'].append(str(e)))
        p.goto('http://127.0.0.1:4180');expect(p.get_by_text('Saldo livre para gastar',exact=True)).to_be_visible()
        p.evaluate('()=>navigator.serviceWorker.ready');p.reload();expect(p.get_by_text('Saldo livre para gastar',exact=True)).to_be_visible()
        p.get_by_role('button',name='Novo lançamento',exact=True).click()
        d=p.get_by_role('dialog');d.get_by_label('Valor').fill('37,25');d.get_by_label('Descrição (opcional)').fill('Preservação R90');d.get_by_role('button',name='Salvar',exact=True).click();expect(d).to_have_count(0)
        getrecords="""async()=>await new Promise((res,rej)=>{const r=indexedDB.open('ContasEmDia2027DB');r.onsuccess=()=>{const d=r.result,t=d.transaction(['despesas','metadados']);const a=t.objectStore('despesas').getAll(),b=t.objectStore('metadados').get('revisao_app');t.oncomplete=()=>{res({rows:a.result,rev:b.result?.valor});d.close()};t.onerror=rej};r.onerror=rej})"""
        before=p.evaluate(getrecords);ck('R90 real com registro',before['rev']=='R90' and len(before['rows'])==1,before)
        state['dir']=root/'dist'
        p.evaluate('async()=>{const r=await navigator.serviceWorker.getRegistration();await r.update()}')
        expect(p.get_by_role('button',name='Atualizar agora')).to_be_visible(timeout=30000)
        with p.expect_navigation(wait_until='domcontentloaded',timeout=30000):
            p.get_by_role('button',name='Atualizar agora').click()
        expect(p.get_by_role('heading',name='Meta mensal de investimento')).to_be_visible(timeout=30000)
        after=p.evaluate(getrecords);ck('R100 e dados idênticos',after['rev']=='R100' and after['rows']==before['rows'],after)
        p.wait_for_function('()=>navigator.serviceWorker.controller?.state === \"activated\"',timeout=15000)
        ck('SW ativo',p.evaluate('()=>navigator.serviceWorker.controller?.state')=='activated','activated')
        c.set_offline(True);p.reload();expect(p.get_by_role('heading',name='Meta mensal de investimento')).to_be_visible()
        after_offline=p.evaluate(getrecords);ck('R100 reaberto offline preserva dados',after_offline==after,after_offline)
        ck('sem erros não tratados',not res['errors'],res['errors']);b.close()
except Exception as e:
    res['failure']=str(e)
finally:
    pathlib.Path('evidence/update-r90-r100.json').write_text(json.dumps(res,ensure_ascii=False,indent=2))
    server.shutdown()
print(json.dumps(res,ensure_ascii=False)[:1800])
raise SystemExit(1 if res.get('failure') else 0)
