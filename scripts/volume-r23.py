"""Volume real em IndexedDB do Chromium; dados sintéticos isolados do usuário."""
import os, json, time
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from threading import Thread
class Quiet(SimpleHTTPRequestHandler):
    def __init__(self,*a,**kw):super().__init__(*a,directory=str(Path.cwd()/'dist'),**kw)
    def log_message(self,*a):pass
s=ThreadingHTTPServer(('127.0.0.1',4176),Quiet);Thread(target=s.serve_forever,daemon=True).start()
results=[]
with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path=os.environ.get('PLAYWRIGHT_CHROMIUM_EXECUTABLE','/tmp/chromium'),args=['--no-sandbox'])
    p=b.new_page();p.goto('http://127.0.0.1:4176');expect(p.get_by_text('Saldo livre para gastar',exact=True)).to_be_visible()
    for n in [100,1000,10000,50000]:
        r=p.evaluate("""async n=>{
          const open=()=>new Promise((res,rej)=>{const q=indexedDB.open('ContasEmDia2027DB');q.onsuccess=()=>res(q.result);q.onerror=()=>rej(q.error);});
          const db=await open();let t=performance.now(), soma=0;
          await new Promise((res,rej)=>{const tx=db.transaction('despesas','readwrite'),st=tx.objectStore('despesas');st.clear();for(let i=0;i<n;i++){let valor=1200+i%15350;soma+=valor;st.add({id:'vol-'+i,descricao:['Mercado','Aluguel','Farmácia','Energia','Internet'][i%5],valorCentavos:valor,categoriaId:['cat-mercado','cat-moradia','cat-saude','cat-contas-basicas','cat-comunicacao'][i%5],data:'2027-01-'+String(1+i%26).padStart(2,'0'),competencia:'2027-01',formaPagamento:'pix',tipo:i%2?'fixa':'variavel',situacao:'realizada',criadoEm:'2027-01-26T00:00:00Z',atualizadoEm:'2027-01-26T00:00:00Z'});}tx.oncomplete=res;tx.onerror=()=>rej(tx.error);});
          const gravacaoMs=performance.now()-t;db.close();t=performance.now();const db2=await open();const rows=await new Promise((res,rej)=>{let q=db2.transaction('despesas').objectStore('despesas').getAll();q.onsuccess=()=>res(q.result);q.onerror=()=>rej(q.error)});const leituraMs=performance.now()-t;t=performance.now();let observado=rows.reduce((s,r)=>s+r.valorCentavos,0),qtd=rows.filter(r=>r.categoriaId==='cat-mercado').length;
          db2.close();return {n,gravacaoMs,leituraMs,consultaMs:performance.now()-t,esperado:soma,observado,quantidade:rows.length,mercado:qtd,heap:performance.memory?.usedJSHeapSize??null};
        }""",n)
        assert r['esperado']==r['observado'] and r['quantidade']==n and r['mercado']==n//5
        r['status']='PASS';results.append(r)
    # Native app export and restore for persisted 50k dataset (not artificial output)
    p.reload();p.locator('aside').get_by_role('button',name='Configurações',exact=True).click()
    t=time.monotonic()
    with p.expect_download(timeout=60000) as down:p.get_by_role('button',name='Exportar backup JSON').click()
    path=Path(down.value.path());backup=path.read_bytes();elapsed=(time.monotonic()-t)*1000
    data=json.loads(backup);assert len(data['dados']['despesas'])==50000
    p.locator('input[type=file]').set_input_files({'name':'volume.json','mimeType':'application/json','buffer':backup})
    expect(p.get_by_role('button',name='Restaurar atomicamente')).to_be_visible(timeout=60000)
    t=time.monotonic();p.get_by_role('button',name='Restaurar atomicamente').click()
    expect(p.get_by_text('Backup restaurado atomicamente.',exact=False)).to_be_visible(timeout=90000)
    restore=(time.monotonic()-t)*1000
    results[-1].update({'backupBytes':len(backup),'exportacaoMs':elapsed,'restauracaoMs':restore})
    b.close()
Path('volume-r23.json').write_text(json.dumps(results,indent=2))
s.shutdown()
