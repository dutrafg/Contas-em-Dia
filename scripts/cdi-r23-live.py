"""Teste de integração real com a API do BCB; não injeta resultados."""
import os,json
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from threading import Thread
class Quiet(SimpleHTTPRequestHandler):
    def __init__(self,*a,**kw):super().__init__(*a,directory=str(Path.cwd()/'dist'),**kw)
    def log_message(self,*a):pass
s=ThreadingHTTPServer(('127.0.0.1',4178),Quiet);Thread(target=s.serve_forever,daemon=True).start()
result={}
with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path=os.environ.get('PLAYWRIGHT_CHROMIUM_EXECUTABLE','/tmp/chromium'),args=['--no-sandbox'])
    p=b.new_page(viewport={'width':1366,'height':800})
    errors=[];responses=[]
    p.on('requestfailed',lambda e:errors.append({'url':e.url,'falha':e.failure}) if 'api.bcb.gov.br' in e.url else None)
    p.on('response',lambda r:responses.append({'url':r.url,'status':r.status}) if 'api.bcb.gov.br' in r.url else None)
    replay=os.environ.get('BCB_FIXTURE_DIR')
    if replay:
        def responder(route):
            file='bcb-anual.json' if '4389' in route.request.url else 'bcb-range-final.json'
            route.fulfill(status=200,content_type='application/json',headers={'Access-Control-Allow-Origin':'*'},body=(Path(replay)/file).read_bytes())
        p.route('https://api.bcb.gov.br/**',responder)
    p.goto('http://127.0.0.1:4178')
    expect(p.get_by_text('Saldo livre para gastar',exact=True)).to_be_visible()
    p.locator('aside').get_by_role('button',name='Investimentos',exact=True).click()
    p.get_by_role('button',name='Atualizar BCB').click()
    try:
        expect(p.get_by_text('CDI atualizado via BCB:',exact=False)).to_be_visible(timeout=20000)
        data=p.evaluate("""()=>new Promise((res,rej)=>{let q=indexedDB.open('ContasEmDia2027DB');q.onsuccess=()=>{let d=q.result;let r=d.transaction('configuracoes').objectStore('configuracoes').get('principal');r.onsuccess=()=>{let v=r.result;res({n:v.serieHistoricaCdi?.length??0,data:v.dataTaxaCdiManual,taxa:v.taxaCdiAnualManual});d.close()};};q.onerror=()=>rej(q.error)})""")
        assert data['n']>100,data
        result={'status':'PASS','persistido':data}
    except Exception as e:result={'status':'BLOCKED' if errors else 'FAIL','erro':str(e),'observado':p.locator('main').inner_text()[-1000:]}
    result.update({'respostas':responses,'errosRede':errors,'modo':'REPLAY de respostas oficiais baixadas via HTTP' if replay else 'LIVE via Chromium'})
    b.close()
Path('cdi-r23-replay.json' if os.environ.get('BCB_FIXTURE_DIR') else 'cdi-r23-live.json').write_text(json.dumps(result,ensure_ascii=False,indent=2))
s.shutdown()
