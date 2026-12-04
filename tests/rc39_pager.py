"""Verifica paginação via teclado e disposição dos filtros (DOM, memória)."""
import hashlib,json,sys,os,shutil
from pathlib import Path
from playwright.sync_api import sync_playwright
from browser_helpers import load_visual_mock,open_group,wait_for
build=Path(sys.argv[1]);out=Path(sys.argv[2]);checks=[];errors=[]
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ.get('CED_CHROMIUM') or shutil.which('chromium'),args=['--no-sandbox'])
 for w in (320,390,1366):
  page=b.new_page(viewport={'width':w,'height':844},locale='pt-BR');page.set_default_timeout(3500);page.on('pageerror',lambda e:errors.append(str(e)));page.on('dialog',lambda d:d.accept());load_visual_mock(page,build);page.wait_for_selector('nav')
  page.locator('nav [data-tab=ajustes]').click();open_group(page,'#settings-data')
  fixture={'version':1,'revision':0,'categories':['Outros'],'limits':{},'items':[dict(id=f'qa{i}',title=f'Compra {i:03}',date='2026-12-01',status='realizado',cents=1250,type='saida',category='Outros') for i in range(101)]}
  page.locator('#import-file').set_input_files({'name':'qa.json','mimeType':'application/json','buffer':json.dumps(fixture).encode()});wait_for(page,'document.querySelector(".toast")?.textContent.includes("Backup restaurado")');page.locator('nav [data-tab=lancamentos]').click()
  def test(name,fn):
   try:fn();checks.append({'name':name,'status':'ok'})
   except Exception as e:checks.append({'name':name,'status':'fail','detail':str(e)[:500]})
  def paginate():
   nxt=page.locator('[data-entry-page="1"]');nxt.focus();page.keyboard.press('Enter');assert page.locator('#records .item').count()==50;assert 'Compra 050' in page.locator('#records .item').first.inner_text();assert page.evaluate('document.activeElement.id==="entry-page-status"'),'foco perdido na troca de página';page.locator('[data-entry-page="2"]').click();assert page.locator('#records .item').count()==1;assert page.evaluate('document.activeElement.id==="entry-page-status"');assert '101' in page.locator('#entry-page-status').inner_text();page.locator('[data-entry-page="1"]').click();assert page.locator('#records .item').count()==50
  test(f'Paginação por teclado e bordas {w}',paginate)
  def layout():
   page.locator('#entry-advanced-toggle').click();a=page.locator('.entry-search-bar').bounding_box();d=page.locator('#entry-advanced').bounding_box();assert d['y']>=a['y']+a['height']-1,'filtros avançados não ocupam linha própria';assert d['width']>=a['width']-1;assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1');page.locator('#entry-advanced-toggle').click();page.evaluate('window.scrollTo(0,0)');page.screenshot(path=str(out.parent/f'RC39-lancamentos-{w}.png'))
  test(f'Filtros em largura integral {w}',layout);page.close()
 b.close()
r={'buildSha256':hashlib.sha256(build.read_bytes()).hexdigest(),'scope':'Chromium DOM, armazenamento em memória','checks':checks,'pageErrors':errors};out.write_text(json.dumps(r,ensure_ascii=False,indent=2));print(json.dumps(r,ensure_ascii=False));sys.exit(bool(errors or any(x['status']!='ok' for x in checks)))
