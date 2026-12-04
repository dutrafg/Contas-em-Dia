"""Exportações reais, leitor independente, contexto Chromium offline. Sem instalação PWA."""
from pathlib import Path
from playwright.sync_api import sync_playwright
from browser_helpers import instrumented_html, wait_for
import csv, json, hashlib, fitz, sys, base64, io, time
from decimal import Decimal
root=Path(sys.argv[1]); build=root/'Contas-em-Dia-v1.7.0-RC41-Homologacao.html';checks=[];requests=[]; artifacts={}
def check(name,fn):
 try: fn();checks.append({'name':name,'status':'ok'})
 except Exception as e:checks.append({'name':name,'status':'fail','detail':str(e)[:500]})
def rows(text):return list(csv.DictReader(io.StringIO(text.lstrip('\ufeff')),delimiter=';'))
def cents(row):return int(Decimal(row['fluxo_brl'].replace(',','.'))*100)
def write(name,data):
 p=root/name;p.write_bytes(data);artifacts[name]=hashlib.sha256(data).hexdigest();return p
html=build.read_text();start=html.index('// CED_RUNTIME_BOOT');end=html.index('})();',start)+5
html=html[:start]+'globalThis.qa={initial,validate,buildFinancialReport,reportCsv,reportPdf};})();'+html[end:]
# Oráculo fora da aplicação. 1.000 lançamentos, incluindo valores no teto por item.
cat='Mercado';other='Outros'; records=[]
for i in range(998):
 typ=['entrada','saida','investimento'][i%3];date=['2026-11-30','2026-12-01','2026-12-31','2027-01-01'][i%4];status='previsto' if i%5==0 else 'realizado';v=99999999900 if i%17==0 else 1+i*37
 records.append(dict(id=f'qa{i:04}',title=f'QA {i:04} ação café '+('W'*65 if i%19==0 else 'descrição'),type=typ,date=date,status=status,cents=v,category=cat if i%2 else other))
records.extend([dict(id='carteira-e1',title='Aporte QA carteira',type='investimento',date='2026-12-01',status='realizado',cents=5000,category=other,portfolioEventId='e1'),dict(id='carteira-e2',title='Resgate QA carteira',type='entrada',date='2026-12-02',status='realizado',cents=3000,category=other,portfolioEventId='e2')]);
formulas=['=1+1','+123','-123','@SUM(A1)','\u200b=1','\t=1','＝1','\r\n=1','  +1',';"café"','🧪'*49]
for i,v in enumerate(formulas):records[i*4+1]['title']=v
book={'version':1,'accounts':[{'id':'a','name':'QA','goal':'','target':0}],'events':[{'id':'e1','accountId':'a','type':'aporte','date':'2026-12-01','cents':5000},{'id':'e2','accountId':'a','type':'resgate','date':'2026-12-02','cents':3000}]}
base={'first':'2026-12-01','last':'2026-12-31','cutoff':'2026-12-02'}
filters=[{}, {'type':'resgate'},{'type':'entrada'},{'type':'saida'},{'type':'investimento'},{'status':'previsto'},{'status':'realizado'},{'category':cat},{'category':cat,'status':'previsto','type':'saida'},{'first':'2026-12-02','last':'2026-12-02'},{'first':'2028-02-29','last':'2028-02-29'}]
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=__import__('os').environ.get('CED_CHROMIUM') or __import__('shutil').which('chromium'),args=['--no-sandbox']);ctx=b.new_context(offline=True,accept_downloads=True);page=ctx.new_page();page.on('request',lambda r:requests.append(r.url));page.set_content(instrumented_html(html),wait_until='load');wait_for(page, '!!globalThis.jspdf && !!globalThis.cedPdfFonts && !!globalThis.qa')
 output=page.evaluate('''async({records,book,base,filters})=>{let d=qa.initial();d.items=records;d.portfolio=book;d.revision=7;d=qa.validate(d);const reports=filters.map(f=>qa.buildFinancialReport(d,{...base,...f}));const encode=async(blob)=>{let a=new Uint8Array(await blob.arrayBuffer());let s='';for(let i=0;i<a.length;i+=8192)s+=String.fromCharCode(...a.subarray(i,i+8192));return btoa(s)};const r=reports[0];d.items[0].title='MUTACAO POSTERIOR';const pdf=await encode(qa.reportPdf(r));const summary=await encode(qa.reportPdf(r,{includeEntries:false}));return {csv:reports.map(x=>qa.reportCsv(x)),totals:reports.map(x=>({totals:{...x.totals,categories:[...x.totals.categories]},filtered:x.filtered,planned:x.planned,balances:x.balances})),pdf,summary,online:navigator.onLine};}''',dict(records=records,book=book,base=base,filters=filters))
 # CSV no limite de 100 mil registros: download real, sem transportar string por avaliação.
 with page.expect_download(timeout=60000) as dl:
  page.evaluate('''()=>{const d=qa.initial();d.revision=9;d.items=Array.from({length:100000},(_,i)=>({id:'load-'+i,title:'Carga '+i,type:i%2?'saida':'entrada',category:'Outros',cents:100,date:'2026-12-01',status:'realizado'}));const r=qa.buildFinancialReport(qa.validate(d),{first:'2026-12-01',last:'2026-12-31',cutoff:'2026-12-03'});const a=document.createElement('a');const url=URL.createObjectURL(new Blob([qa.reportCsv(r)],{type:'text/csv'}));a.href=url;a.download='RC41-extreme-100k.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),10000)}''')
 path=root/'RC41-extreme-100k.csv';dl.value.save_as(str(path));artifacts[path.name]=hashlib.sha256(path.read_bytes()).hexdigest();b.close()
pdf=write('RC41-extreme-full.pdf',base64.b64decode(output['pdf']));summary=write('RC41-extreme-summary.pdf',base64.b64decode(output['summary']));csvpath=write('RC41-extreme-full.csv',output['csv'][0].encode())
def kind(r):return 'resgate' if r.get('portfolioEventId') and r['type']=='entrada' else r['type']
def delta(r):return r['cents'] if r['type']=='entrada' else -r['cents']
def expected(opt):
 rr=[r for r in records if opt['first']<=r['date']<=opt['last']];filtered=[r for r in rr if all(not opt.get(k) or (kind(r) if k=='type' else r[k])==opt[k] for k in ('type','status','category'))];return rr,filtered
for i,f in enumerate(filters):
 def run(i=i,f=f):
  opt=base|f;rr,filtered=expected(opt);actual=rows(output['csv'][i]);assert len(actual)==len(filtered);assert {r['id'] for r in actual}=={r['id'] for r in filtered};by={r['id']:r for r in filtered};assert all(cents(r)==delta(by[r['id']]) and r['tipo']==kind(by[r['id']]) and r['revisão']=='7' for r in actual);t=output['totals'][i];real=[r for r in rr if r['status']=='realizado'];opening=sum(delta(r) for r in records if r['status']=='realizado' and r['date']<opt['first']);assert t['totals']['opening']==opening;assert t['totals']['closing']==opening+sum(map(delta,real));assert t['totals']['projected']==sum(delta(r) for r in records if r['date']<=opt['cutoff']);assert t['totals']['available']==sum(delta(r) for r in records if r['date']<=opt['cutoff'] and r['status']=='realizado');assert all(t['totals'][k]==sum(r['cents'] for r in real if kind(r)==k) for k in ('entrada','saida','investimento','resgate'));assert all(t['filtered'][st]==sum(delta(r) for r in filtered if r['status']==st) for st in ('realizado','previsto'));balance=opening
  for d in t['balances']:
   balance+=sum(delta(r) for r in real if r['date']==d['date']);assert d['balance']==balance
  if t['balances']:assert balance==t['totals']['closing']
 check(f'Filtro {i+1}: {json.dumps(f,ensure_ascii=False)}; linhas, centavos e totais globais',run)
def injection():
 actual={r['id']:r for r in rows(output['csv'][0])}
 for i,v in enumerate(formulas):
  id=f'qa{i*4+1:04}';assert actual[id]['descrição']==("'"+v if i<9 else v),(i,actual[id]['descrição'])
check('CSV: 9 prefixos de fórmula, aspas, Unicode e multilinha',injection)
def verify_pdf():
 with fitz.open(pdf) as doc:
  assert len(doc)>20;txt='\n'.join(p.get_text() for p in doc);assert 'MUTACAO POSTERIOR' not in txt and '[U+1F9EA]' in txt;assert 'Resgate QA carteira' in txt and 'Aporte QA carteira' in txt
  for r in expected(base)[1]:
   if r['title'].startswith('QA '):assert r['title'][:7] in txt,r['id']
  for i,p in enumerate(doc):
   assert f'Página {i+1} / {len(doc)}' in p.get_text();assert len(p.get_text())>100
   for block in p.get_text('blocks'):
    x0,y0,x1,y1=block[:4];assert x0>=0 and y0>=0 and x1<=p.rect.width+1 and y1<=p.rect.height+1,(i,block[:4])
   if i in [0,len(doc)//2,len(doc)-1]:p.get_pixmap().save(root/f'RC41-extreme-page-{i+1}.png')
  with fitz.open(summary) as summ:assert len(summ)==1 and 'Resgate QA carteira' not in summ[0].get_text()
check('PDF: relatório extenso, resumo sem lançamentos, geometria e rodapés',verify_pdf)
def load100k():
 with path.open(encoding='utf-8-sig',newline='') as f:
  count=total=0;seen=set()
  for r in csv.DictReader(f,delimiter=';'):
   count+=1;total+=cents(r);seen.add(r['id']);assert r['revisão']=='9'
  assert count==100000 and len(seen)==100000 and total==0
check('CSV: 100 mil registros, IDs, revisão e saldo conciliado',load100k)
def offline():assert output['online'] is False and not [r for r in requests if r.startswith(('http:','https:'))],requests
check('Exportação com rede desativada e sem dependências HTTP',offline)
result={'buildSha256':hashlib.sha256(build.read_bytes()).hexdigest(),'scope':'Chromium offline com HTML incorporado e funções reais; leitura independente CSV/PyMuPDF; não PWA instalado','checks':checks,'artifacts':artifacts,'offline':not output['online'],'externalRequests':[r for r in requests if r.startswith(('http:','https:'))]};(root/'report-extended.json').write_text(json.dumps(result,ensure_ascii=False,indent=2));print('total',len(checks),'falhas',[(x['name'],x.get('detail')) for x in checks if x['status']=='fail']);sys.exit(any(x['status']=='fail' for x in checks))
