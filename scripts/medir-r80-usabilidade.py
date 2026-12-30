"""Mede abertura e lançamento idêntico em navegador real, com contexto limpo a cada rodada."""
import json, os, pathlib, threading, time, statistics, gzip
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from playwright.sync_api import sync_playwright, expect
from datetime import datetime

root=pathlib.Path.cwd()
state={'dir':root/'dist'}
class H(SimpleHTTPRequestHandler):
    def __init__(self,*args,**kwargs): super().__init__(*args,directory=str(state['dir']),**kwargs)
    def log_message(self,*args): pass
    def end_headers(self): self.send_header('Cache-Control','no-store');super().end_headers()
server=ThreadingHTTPServer(('127.0.0.1',4186),H);threading.Thread(target=server.serve_forever,daemon=True).start()
res={}
with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path=os.environ['PLAYWRIGHT_CHROMIUM_EXECUTABLE'],args=['--no-sandbox'])
    for rev,path in [('R70',root.parent/'contas-r70-base-dist'),('R80',root/'dist')]:
        state['dir']=path
        launch=[];boot=[];footer=[]
        for i in range(5):
            c=b.new_context(viewport={'width':390,'height':844},service_workers='block');p=c.new_page();p.clock.set_fixed_time(datetime(2027,1,26,15))
            t=time.perf_counter();p.goto('http://127.0.0.1:4186',wait_until='domcontentloaded');expect(p.get_by_text('Saldo livre para gastar',exact=True)).to_be_visible();boot.append(round((time.perf_counter()-t)*1000,1))
            if i==0:p.screenshot(path=str(root/'evidence-r80'/f'{rev}-mobile-inicial.png'),full_page=True)
            t=time.perf_counter();p.get_by_role('button',name='Novo lançamento rápido').click();d=p.get_by_role('dialog')
            d.get_by_label('Valor').fill('28,90')
            # selecionar categoria já existente, sem preencher dados opcionais
            d.get_by_label('Categoria',exact=True).select_option('cat-mercado')
            save=d.get_by_role('button',name='Salvar',exact=True);box=save.bounding_box()
            footer.append(bool(box and box['y']>=0 and box['y']+box['height']<=844))
            if i==0:p.screenshot(path=str(root/'evidence-r80'/f'{rev}-mobile-lancamento.png'))
            save.click();expect(d).to_have_count(0);launch.append(round((time.perf_counter()-t)*1000,1))
            p.get_by_role('navigation',name='Navegação inferior').get_by_role('button',name='Registros',exact=True).click()
            expect(p.get_by_text('Mercado',exact=True).last).to_be_visible()
            c.close()
        assets=list((path/'assets').glob('*'));initial=[x for x in assets if x.name.startswith(('index-','vendor-','storage-'))]
        res[rev]={'acoes':4,'aberturaMs':boot,'medianaAberturaMs':statistics.median(boot),'lancamentoMs':launch,'medianaLancamentoMs':statistics.median(launch),'salvarNoViewport':footer,'gzipInicial':sum(len(gzip.compress(x.read_bytes())) for x in initial),'assetsBrutos':sum(x.stat().st_size for x in assets)}
    b.close()
server.shutdown()
(root/'evidence-r80/usabilidade.json').write_text(json.dumps(res,ensure_ascii=False,indent=2));print(json.dumps(res,ensure_ascii=False))
