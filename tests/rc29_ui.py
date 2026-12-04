"""Regressões de relatórios com dados sintéticos e Chromium; armazenamento em memória."""
import hashlib,json,sys,os,shutil
from pathlib import Path
from playwright.sync_api import sync_playwright
from browser_helpers import open_group, instrumented_html, wait_for
build=Path(sys.argv[1]);out=Path(sys.argv[2]);checks=[];errors=[]
html=build.read_text().replace('if (!supportsPwaOrigin() && location.protocol === "file:") {','if (true) {',1).replace('<div id="app"></div>','<div id="app"></div><script>Object.defineProperty(window,"localStorage",{value:(()=>{const m=new Map();return {getItem:k=>m.has(k)?m.get(k):null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k)}})()});</script>',1)
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ.get('CED_CHROMIUM') or shutil.which('chromium'),args=['--no-sandbox']);page=b.new_page(viewport={'width':390,'height':844},locale='pt-BR');page.set_default_timeout(3000);page.on('pageerror',lambda e:errors.append(str(e)));page.on('dialog',lambda d:d.accept('Feira') if d.type=='prompt' else d.accept());page.set_content(instrumented_html(html));page.wait_for_selector('nav')
 def tab(t):page.locator(f'nav [data-tab="{t}"]').click()
 def test(name,fn):
  try:fn();checks.append({'name':name,'status':'ok'})
  except Exception as e:checks.append({'name':name,'status':'fail','detail':str(e)[:600]})
 def restore(title,category):
  tab('ajustes');data={'version':1,'revision':0,'limits':{category:100},'categories':['Outros',category],'items':[{'id':'qa','title':title,'type':'saida','category':category,'date':'2026-12-01','status':'realizado','cents':1234}]};page.locator('#import-file').set_input_files({'name':'qa.json','mimeType':'application/json','buffer':json.dumps(data).encode()});wait_for(page, 'document.querySelector(".toast")?.textContent.includes("Backup restaurado")')
 def query(category):
  tab('relatorios');open_group(page, '#report-advanced');page.fill('#report-filter [name=first]','2026-12-01');page.fill('#report-filter [name=last]','2026-12-31');page.select_option('#report-filter [name=category]',category);page.click('#report-generate');page.wait_for_selector('.report-results')
 restore('Compra QA anterior','Mercado');query('Mercado')
 def renamed():
  tab('limites');page.locator('[data-rename="Mercado"]').click();page.wait_for_selector('[data-rename="Feira"]');tab('relatorios');assert page.locator('#report-filter [name=category]').input_value()=='Feira','filtro perde categoria ao renomear';assert 'Compra QA anterior' in page.locator('.report-results').inner_text();assert page.locator('.report-stale').is_visible();page.click('#report-generate');wait_for(page, 'document.querySelector(".report-results").textContent.includes("Categoria Feira")')
 test('Renomeação mantém filtro de relatório e snapshot explícito',renamed)
 def restored():
  restore('Compra QA nova','Nova');tab('relatorios');assert page.locator('.report-results').count()==0,'snapshot antigo continua exposto após substituir base';assert page.locator('#report-pdf').count()==0;assert page.locator('#report-filter [name=category]').input_value()=='';query('Nova');assert 'Compra QA nova' in page.locator('.report-results').inner_text();assert 'Compra QA anterior' not in page.locator('.report-results').inner_text()
 test('Restaurar outra base descarta relatório antigo e exige nova consulta',restored)
 b.close()
r={'buildSha256':hashlib.sha256(build.read_bytes()).hexdigest(),'checks':checks,'pageErrors':errors,'scope':'Chromium DOM, armazenamento em memória'};out.write_text(json.dumps(r,ensure_ascii=False,indent=2));print(json.dumps(r,ensure_ascii=False));sys.exit(bool(errors or any(x['status']!='ok' for x in checks)))
