"""Testa a interface de recuperação com armazenamento injetado; não é quota nativa."""
from pathlib import Path
import hashlib, json, sys, shutil, os
from playwright.sync_api import sync_playwright
from browser_helpers import open_group, instrumented_html, wait_for
build=Path(sys.argv[1]);out=Path(sys.argv[2]);checks=[];errors=[]
KEY='contas-em-dia-v1';Q=KEY+'-corrompido';H=KEY+'-pre-restore'
fixture={'version':1,'revision':0,'categories':['Outros'],'limits':{},'items':[{'id':'qa','title':'QA','category':'Outros','date':'2026-01-01','cents':1234,'type':'entrada','status':'realizado'}]}
raw=json.dumps(fixture)
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ.get('CED_CHROMIUM') or shutil.which('chromium'),args=['--no-sandbox']);page=b.new_page(accept_downloads=True,locale='pt-BR');page.set_default_timeout(4000);page.on('pageerror',lambda e:errors.append(str(e)));page.on('dialog',lambda d:d.accept())
 def load(seed,failkey=None):
  script='<script>Object.defineProperty(window,"localStorage",{configurable:true,value:(()=>{const m=new Map('+json.dumps(list(seed.items()))+');return {getItem:k=>m.get(k)??null,setItem:(k,v)=>{if(k==='+json.dumps(failkey)+')throw new DOMException("QA","QuotaExceededError");m.set(k,String(v))},removeItem:k=>m.delete(k)}})()});</script>'
  html=build.read_text().replace('if (!supportsPwaOrigin() && location.protocol === "file:") {','if (true) {',1).replace('<div id="app"></div>','<div id="app"></div>'+script,1)
  page.goto('about:blank');page.set_content(instrumented_html(html));page.wait_for_selector('nav')
 def download(selector,expected):
  with page.expect_download() as d:page.locator(selector).click()
  assert Path(d.value.path()).read_text()==expected
 def test(name,fn):
  try:fn();checks.append({'name':name,'status':'ok'})
  except Exception as e:checks.append({'name':name,'status':'fail','detail':str(e)[:800]})
 def history():
  load({H:raw});assert page.locator('.load-warning').is_visible();download('#download-corrupt',raw);assert page.evaluate('k=>localStorage.getItem(k)',KEY) is None
 def distinct():
  load({KEY:'segunda cópia',Q:'primeira cópia'});page.locator('nav [data-tab="ajustes"]').click();page.locator('#import-file').set_input_files({'name':'qa.json','mimeType':'application/json','buffer':raw.encode()});wait_for(page,'document.querySelector(".toast")?.textContent.includes("Backup restaurado")');assert not page.locator('.load-warning').count();open_group(page, '#settings-data');open_group(page, '#settings-backup-advanced');download('#download-retained-copy','primeira cópia');assert page.evaluate('k=>localStorage.getItem(k)',H)=='segunda cópia'
 def quota():
  load({KEY:'original intacto'},Q);download('#download-corrupt','original intacto');assert page.evaluate('k=>localStorage.getItem(k)',KEY)=='original intacto'
 test('Histórico isolado: alerta e download intacto',history);test('Restauração: segunda cópia no histórico e primeira acessível em Ajustes',distinct);test('Falha injetada ao duplicar: download do original',quota);b.close()
r={'buildSha256':hashlib.sha256(build.read_bytes()).hexdigest(),'checks':checks,'pageErrors':errors,'scope':'Chromium DOM, localStorage injetado; não valida persistência nativa'};out.write_text(json.dumps(r,ensure_ascii=False,indent=2));print(json.dumps(r,ensure_ascii=False,indent=2));sys.exit(bool(errors or any(x['status']!='ok' for x in checks)))
