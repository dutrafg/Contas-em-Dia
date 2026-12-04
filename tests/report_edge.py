"""Exporta PDFs reais com jsPDF embutido; leitor independente confere textos, geometria e CSV."""
from pathlib import Path
from playwright.sync_api import sync_playwright
from browser_helpers import instrumented_html, wait_for
import csv, json, hashlib, fitz, re, sys
from decimal import Decimal
root=Path(sys.argv[1] if len(sys.argv)>1 else 'dist'); build=root/'Contas-em-Dia-v1.7.0-RC41-Homologacao.html'
results=[]
def check(name, fn):
 try:fn();results.append({'name':name,'status':'ok'})
 except Exception as e:results.append({'name':name,'status':'fail','detail':str(e)[:300]})
def read_csv(path):
 with path.open(encoding='utf-8-sig',newline='') as f:return list(csv.DictReader(f,delimiter=';'))
def verify_small():
 rows=read_csv(root/'RC41-relatorio-sintetico.csv');assert {r['tipo'] for r in rows}=={'resgate','saida'},rows
 assert sum(Decimal(r['fluxo_brl'].replace(',','.')) for r in rows)==Decimal('7.66')
 with fitz.open(root/'RC41-relatorio-sintetico.pdf') as d:
  assert len(d)==1; t=d[0].get_text();assert 'Café QA' in t and 'Resgate · CDB QA' in t and 'R$ 7,66' in t and 'Página 1 / 1' in t
check('PDF/CSV de interface conciliados por leitor independente',verify_small)
html=build.read_text(); marker='// CED_RUNTIME_BOOT'; start=html.index(marker); end=html.index('})();',start)+5
# Somente harness: evita boot e publica funções reais, sem alterar a distribuição.
html=html[:start]+'globalThis.qa={initial,validate,buildFinancialReport,reportCsv,reportPdf};})();'+html[end:]
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=__import__('os').environ.get('CED_CHROMIUM') or __import__('shutil').which('chromium'),args=['--no-sandbox']);page=b.new_page(accept_downloads=True);page.set_content(instrumented_html(html),wait_until='load');wait_for(page, '!!globalThis.jspdf && !!globalThis.cedPdfFonts && !!globalThis.qa')
 result=page.evaluate('''async()=>{let d=qa.initial();const item=(id,title,type,cents,date,status='realizado')=>({id,title,type,cents,date,status,category:'Outros'});d.items.push(item('income','Receita anterior','entrada',100000,'2026-11-30'));for(let i=0;i<120;i++)d.items.push(item('edge-'+i,`Lançamento ${String(i).padStart(3,'0')} ação café ${' descrição'.repeat(6)}`,'saida',101+i,'2026-12-01'));d.items.push(item('formula','=SUM(1,2); "Café"','saida',99,'2026-12-02'));d.items.push(item('unicode','🧪'.repeat(49),'saida',123,'2026-12-02'));d.items.push(item('future','Previsto futuro','saida',500,'2026-12-31','previsto'));d=qa.validate(d);const options={first:'2026-12-01',last:'2026-12-31',cutoff:'2026-12-03'};const r=qa.buildFinancialReport(d,options);const filtered=qa.buildFinancialReport(d,{...options,status:'previsto'});const empty=qa.buildFinancialReport(d,{...options,first:'2027-01-01',last:'2027-01-31'});d.items[1].title='ALTERADO APÓS SNAPSHOT';const encode=async(blob)=>{let a=new Uint8Array(await blob.arrayBuffer());let s='';for(let i=0;i<a.length;i+=8192)s+=String.fromCharCode(...a.subarray(i,i+8192));return btoa(s)};return {long:await encode(qa.reportPdf(r)),empty:await encode(qa.reportPdf(empty)),filtered:await encode(qa.reportPdf(filtered)),csv:qa.reportCsv(r),filteredCsv:qa.reportCsv(filtered),emptyCsv:qa.reportCsv(empty)};}''');b.close()
import base64
for kind in ['long','empty','filtered']:(root/f'RC41-{kind}.pdf').write_bytes(base64.b64decode(result[kind]))
for kind,key in [('long','csv'),('filtered','filteredCsv'),('empty','emptyCsv')]: (root/f'RC41-{kind}.csv').write_text(result[key],encoding='utf-8')
def long_csv():
 rows=read_csv(root/'RC41-long.csv');assert len(rows)==123,len(rows);assert len({r['id'] for r in rows})==123;assert sum(Decimal(r['fluxo_brl'].replace(',','.')) for r in rows)==-Decimal(sum(range(101,221))+99+123+500)/100;assert next(r for r in rows if r['id']=='formula')['descrição']=="'=SUM(1,2); \"Café\"";assert next(r for r in rows if r['id']=='unicode')['descrição']=='🧪'*49;assert 'ALTERADO APÓS SNAPSHOT' not in str(rows)
check('CSV longo: 123 IDs, centavos, fórmulas, Unicode e snapshot congelado',long_csv)
def filter_csv():
 rows=read_csv(root/'RC41-filtered.csv');assert len(rows)==1 and rows[0]['id']=='future';assert read_csv(root/'RC41-empty.csv')==[]
check('CSV filtrado e vazio',filter_csv)
def long_pdf():
 with fitz.open(root/'RC41-long.pdf') as d:
  assert len(d)>2; all_text='\n'.join(p.get_text() for p in d);assert 'ALTERADO APÓS SNAPSHOT' not in all_text
  for i in range(120):assert f'Lançamento {i:03d}' in all_text,i
  assert '[U+1F9EA]' in all_text
  for i,p in enumerate(d):
   t=p.get_text();assert f'Página {i+1} / {len(d)}' in t;assert len(t)>100
   for block in p.get_text('blocks'):
    x0,y0,x1,y1=block[:4];assert x0>=0 and y0>=0 and x1<=p.rect.width+1 and y1<=p.rect.height+1,(i,block)
  for i in [0,len(d)//2,len(d)-1]:d[i].get_pixmap(matrix=fitz.Matrix(1,1)).save(root/f'RC41-relatorio-pagina-{i+1}.png')
check('PDF multipágina: 120 descrições, glifos, rodapé e limites físicos',long_pdf)
def empty_filtered():
 for kind,label in [('empty','Nenhum lançamento neste recorte.'),('filtered','Previsto futuro')]:
  with fitz.open(root/f'RC41-{kind}.pdf') as d:
   assert len(d)==1; t=d[0].get_text();assert label in t;assert 'Página 1 / 1' in t
   if kind=='filtered':assert 'Lançamento 000' not in t
check('PDF vazio e filtrado sem página extra',empty_filtered)
report={'buildSha256':hashlib.sha256(build.read_bytes()).hexdigest(),'environment':'Chromium com funções reais em harness sem boot; PyMuPDF e csv Python independentes','checks':results,'artifacts':{name:hashlib.sha256((root/name).read_bytes()).hexdigest() for name in (f'RC41-{kind}.{ext}' for kind in ('long','empty','filtered','relatorio-sintetico') for ext in ('pdf','csv'))}}
(root/'reports-edge.json').write_text(json.dumps(report,ensure_ascii=False,indent=2));print(json.dumps(report,ensure_ascii=False,indent=2));sys.exit(any(x['status']!='ok' for x in results))
