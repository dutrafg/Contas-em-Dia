"""Exporta JSON da Central de Diagnóstico na build real; testa paisagem e responsividade."""
import json, os, pathlib, threading
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from playwright.sync_api import sync_playwright, expect
root=pathlib.Path.cwd();out=root/'evidence-r80'
class H(SimpleHTTPRequestHandler):
    def __init__(self,*args,**kw):super().__init__(*args,directory=str(root/'dist'),**kw)
    def log_message(self,*args):pass
server=ThreadingHTTPServer(('127.0.0.1',4187),H);threading.Thread(target=server.serve_forever,daemon=True).start()
report={'responsividade':[],'diagnostico':[],'errors':[]}
with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path=os.environ['PLAYWRIGHT_CHROMIUM_EXECUTABLE'],args=['--no-sandbox'])
    p=b.new_page(viewport={'width':1366,'height':768},accept_downloads=True);p.on('pageerror',lambda e:report['errors'].append(str(e)))
    p.goto('http://127.0.0.1:4187');expect(p.get_by_text('Saldo livre para gastar',exact=True)).to_be_visible()
    for w,h in [(360,800),(390,844),(412,915),(768,1024),(1024,768),(1366,768),(844,390),(1920,1080)]:
        p.set_viewport_size({'width':w,'height':h})
        for tela in ['Início','Registros','Cartões','Investimentos','Estatística']:
            nav=p.get_by_role('navigation',name='Navegação inferior') if w<768 else p.locator('aside')
            nav.get_by_role('button',name=tela,exact=True).click();expect(p.get_by_role('heading',name=tela,exact=True).first).to_be_visible()
            assert p.evaluate('document.documentElement.scrollWidth<=document.documentElement.clientWidth+2'),(w,h,tela)
        report['responsividade'].append({'width':w,'height':h,'screens':5,'status':'PASS'})
    p.locator('aside').get_by_role('button',name='Configurações').click()
    p.get_by_text('Avançado — Central de Diagnóstico e auditoria local',exact=True).click()
    for mode,label in [('rapido','Rápido'),('completo','Completo'),('auditoria','Auditoria')]:
        p.get_by_role('button',name=label,exact=True).click()
        expect(p.get_by_role('button',name=label,exact=True)).to_be_enabled(timeout=60000)
        with p.expect_download() as download:p.get_by_role('button',name='Exportar JSON').click()
        dest=out/f'central-{mode}.json';download.value.save_as(dest)
        data=json.loads(dest.read_text());assert data['modo']==mode and data['resumo']['fail']==0 and data['resumo']['pass']==data['resumo']['total'],data['resumo']
        report['diagnostico'].append({'modo':mode,**data['resumo']})
    b.close()
server.shutdown()
(out/'diagnostico-browser.json').write_text(json.dumps(report,ensure_ascii=False,indent=2));print(report)
assert not report['errors']
