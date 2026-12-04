"""Regressões de seleção e filtros: navegador real, persistência em memória."""
import hashlib,json,sys,os,shutil
from pathlib import Path
from playwright.sync_api import sync_playwright
from browser_helpers import open_group, instrumented_html, wait_for
build=Path(sys.argv[1]); out=Path(sys.argv[2]); checks=[]; errors=[]
html=build.read_text().replace('if (!supportsPwaOrigin() && location.protocol === "file:") {','if (true) {',1).replace('<div id="app"></div>','<div id="app"></div><script>Object.defineProperty(window,"localStorage",{value:(()=>{const m=new Map();return {getItem:k=>m.has(k)?m.get(k):null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k)}})()});</script>',1)
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ.get('CED_CHROMIUM') or shutil.which('chromium'),args=['--no-sandbox']); page=b.new_page(viewport={'width':390,'height':844},locale='pt-BR');page.set_default_timeout(2500);page.on('pageerror',lambda e:errors.append(str(e)));page.on('dialog',lambda d:d.accept('Feira') if d.type=='prompt' else d.accept());page.set_content(instrumented_html(html));page.wait_for_selector('nav')
 def tab(t):page.locator(f'nav [data-tab="{t}"]').click()
 def test(name,fn):
  try:fn();checks.append({'name':name,'status':'ok'})
  except Exception as e:checks.append({'name':name,'status':'fail','detail':str(e)[:500]})
 def selection():
  tab('agenda');page.click('#prev');day=page.locator('[data-date]').nth(12);date=day.get_attribute('data-date');day.click();page.click('#close-day');tab('lancamentos');page.click('#new');assert page.locator('#entry-form [name=date]').input_value()==page.evaluate('()=>{const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`}');page.keyboard.press('Escape');tab('agenda');assert page.locator('[data-date][aria-pressed=true]').count()==1,'Agenda perdeu a data selecionada';assert page.locator('[data-date][aria-pressed=true]').get_attribute('data-date')==date
 test('Novo lançamento fora da agenda não muda seleção anterior',selection)
 # Backup sintético com uma categoria e um registro identificável.
 tab('ajustes');payload={'version':1,'revision':0,'limits':{'Mercado':100},'categories':['Outros','Mercado'], 'items':[{'id':'mercado','title':'Compra QA','type':'saida','category':'Mercado','date':'2026-12-01','status':'realizado','cents':1234}]};page.locator('#import-file').set_input_files({'name':'qa.json','mimeType':'application/json','buffer':json.dumps(payload).encode()});wait_for(page, 'document.querySelector(".toast")?.textContent.includes("Backup restaurado")');tab('lancamentos')
 def no_results():
  page.fill('#entry-search [name=text]','inexistente');page.click('#entry-search .primary');assert 'Nenhum lançamento encontrado' in page.locator('#records').inner_text();page.click('#clear-entry-search')
 test('Busca vazia distingue ausência de resultados e base vazia',no_results)
 page.click('#clear-entry-search')
 def renamed():
  open_group(page, '#entry-advanced');page.select_option('#entry-search [name=category]','Mercado');page.click('#entry-search .primary');assert 'Compra QA' in page.locator('#records').inner_text();tab('limites');page.locator('[data-rename="Mercado"]').click();page.wait_for_selector('[data-rename="Feira"]');tab('lancamentos');assert page.locator('#entry-search [name=category]').input_value()=='Feira','Filtro não acompanha identidade da categoria';assert 'Compra QA' in page.locator('#records').inner_text()
 test('Filtro de categoria acompanha renomeação sem perder lançamento',renamed)
 b.close()
r={'buildSha256':hashlib.sha256(build.read_bytes()).hexdigest(),'checks':checks,'pageErrors':errors,'scope':'Chromium DOM, armazenamento em memória, dados sintéticos'};out.write_text(json.dumps(r,ensure_ascii=False,indent=2));print(json.dumps(r,ensure_ascii=False));sys.exit(bool(errors or any(x['status']!='ok' for x in checks)))
