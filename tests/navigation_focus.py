"""E2E independente de foco e navegação: apenas DOM, armazenamento em memória."""
from pathlib import Path
from playwright.sync_api import sync_playwright
from browser_helpers import instrumented_html
import sys, json, hashlib
build=Path(sys.argv[1]); out=Path(sys.argv[2]); checks=[]
html=build.read_text().replace('if (!supportsPwaOrigin() && location.protocol === "file:") {','if (true) {',1).replace('<div id="app"></div>','<div id="app"></div><script>Object.defineProperty(window,"localStorage",{value:(()=>{const m=new Map();return {getItem:k=>m.has(k)?m.get(k):null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k)}})()});</script>',1)
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=__import__('os').environ.get('CED_CHROMIUM') or __import__('shutil').which('chromium'),args=['--no-sandbox']);page=b.new_page(viewport={'width':1366,'height':768});page.set_content(instrumented_html(html));page.wait_for_selector('nav');page.set_default_timeout(1500)
 def test(name,fn):
  try:fn();checks.append({'name':name,'status':'ok'})
  except Exception as e:checks.append({'name':name,'status':'fail','detail':str(e)[:300]})
 def keyboard():
  page.locator('nav [data-tab=agenda]').focus();page.keyboard.press('Enter');assert page.evaluate('document.activeElement.matches("main h1")'),'foco não acompanha a troca de módulo';assert page.locator('nav [aria-current=page]').get_attribute('data-tab')=='agenda'
 test('navegação por teclado leva foco ao título do módulo',keyboard)
 def skip():
  page.locator('.skip-link').focus();assert page.locator('.skip-link').is_visible();page.keyboard.press('Enter');assert page.evaluate('document.activeElement.id === "main-content"'),'atalho não move foco'
 test('atalho de teclado salta a navegação repetida',skip)
 def targets():
  page.set_viewport_size({'width':320,'height':740});page.locator('nav [data-tab=resumo]').click();assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1');assert all(x.bounding_box()['height']>=44 for x in page.locator('nav button').all());assert page.locator('.panel-head button').first.bounding_box()['height']>=44
 test('alvos de toque do menu e atalhos do Resumo têm 44px de altura',targets)
 b.close()
out.write_text(json.dumps({'buildSha256':hashlib.sha256(build.read_bytes()).hexdigest(),'scope':'Chromium DOM com armazenamento de teste, sem leitor de tela', 'checks':checks},ensure_ascii=False,indent=2));print(checks)
if any(x['status']!='ok' for x in checks):sys.exit(1)
