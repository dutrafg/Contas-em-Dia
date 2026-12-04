"""DOM real com dados sintéticos; não valida persistência nativa."""
from pathlib import Path
import json, hashlib, sys, shutil, os
from playwright.sync_api import sync_playwright
from browser_helpers import instrumented_html, wait_for
build=Path(sys.argv[1]); out=Path(sys.argv[2]); checks=[]; errors=[]
html=build.read_text().replace('if (!supportsPwaOrigin() && location.protocol === "file:") {','if (true) {',1).replace('<div id="app"></div>','<div id="app"></div><script>Object.defineProperty(window,"localStorage",{value:(()=>{const m=new Map();return {getItem:k=>m.has(k)?m.get(k):null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k)}})()});</script>',1)
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ.get('CED_CHROMIUM') or shutil.which('chromium'),args=['--no-sandbox']); page=b.new_page(viewport={'width':1366,'height':768},locale='pt-BR');page.set_default_timeout(3000);page.on('pageerror',lambda e:errors.append(str(e)));page.on('dialog',lambda d:d.accept());page.set_content(instrumented_html(html));page.wait_for_selector('nav')
 def test(name,fn):
  try:fn(); checks.append({'name':name,'status':'ok'})
  except Exception as e:checks.append({'name':name,'status':'fail','detail':str(e)[:400]})
 def tab(t):page.locator(f'nav [data-tab="{t}"]').click()
 def zero():
  assert abs(float(page.locator('.cash-plot circle').get_attribute('cy'))-84)<0.01
 test('Saldo zerado usa centro vertical da escala',zero)
 def fixture():
  tab('ajustes');date=page.evaluate('()=>{let d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-01`}');payload={'version':1,'revision':0,'limits':{'Mercado':100},'categories':['Outros','Mercado'], 'items':[{'id':'salario','title':'Salário QA','type':'entrada','category':'Outros','date':date,'status':'realizado','cents':320000},{'id':'mercado','title':'Mercado QA','type':'saida','category':'Mercado','date':date,'status':'realizado','cents':150000}]};page.locator('#import-file').set_input_files({'name':'qa.json','mimeType':'application/json','buffer':json.dumps(payload).encode()});wait_for(page, 'document.querySelector(".toast")?.textContent.includes("Backup restaurado")');tab('resumo')
 fixture()
 def alert():
  assert '1500%' in page.locator('.alert-panel').inner_text();assert '1500%' in page.locator('#limits-summary').inner_text();assert 'Excedente' in page.locator('#limits-summary').inner_text()
 test('Percentual do aviso coincide com orçamento e excedente positivo',alert)
 def hierarchy():
  assert page.locator('.balance-grid').bounding_box()['y'] < page.locator('.alert-panel').bounding_box()['y'];assert page.locator('#show-alerts').count()==0
 test('Resumo prioriza saldo e não duplica aviso',hierarchy)
 def other():
  tab('limites');assert page.locator('#show-alerts,.alert-panel').count()==0;tab('resumo');assert page.locator('.alert-panel').is_visible()
 test('Avisos concentrados no Resumo',other)
 for width,height in [(1366,768),(390,844)]:
  page.set_viewport_size({'width':width,'height':height});tab('resumo');page.evaluate('window.scrollTo(0,0)');page.wait_for_timeout(2200)
  def layout():
   assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1');assert page.locator('.balance-grid').is_visible();assert page.locator('.alert-panel').is_visible()
  test(f'Resumo com dados representativos {width}x{height}',layout)
  page.screenshot(path=str(out.parent/f'RC30-resumo-representativo-{width}.png'),full_page=True,animations='disabled')
 b.close()
result={'buildSha256':hashlib.sha256(build.read_bytes()).hexdigest(),'checks':checks,'pageErrors':errors,'scope':'Chromium DOM e armazenamento em memória; dados sintéticos'};out.write_text(json.dumps(result,ensure_ascii=False,indent=2));print(result);sys.exit(bool(errors or any(x['status']!='ok' for x in checks)))
