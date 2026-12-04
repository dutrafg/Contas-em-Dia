"""Regressões RC38: Chromium DOM com armazenamento em memória."""
import hashlib,json,sys,os,shutil
from pathlib import Path
from playwright.sync_api import sync_playwright
from browser_helpers import load_visual_mock,open_group,wait_for
build=Path(sys.argv[1]);out=Path(sys.argv[2]);checks=[];errors=[]
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ.get('CED_CHROMIUM') or shutil.which('chromium'),args=['--no-sandbox'])
 for w in (320,390,1366):
  page=b.new_page(viewport={'width':w,'height':844},locale='pt-BR');page.set_default_timeout(3500);page.on('pageerror',lambda e:errors.append(str(e)));page.on('dialog',lambda d:d.accept());load_visual_mock(page,build);page.wait_for_selector('nav')
  def tab(t):page.locator(f'nav [data-tab={t}]').click()
  def restore(title):
   tab('ajustes');open_group(page,'#settings-data');fixture={'version':1,'revision':0,'categories':['Outros'],'limits':{},'items':[dict(id='qa',title=title,date='2026-12-01',status='realizado',cents=1250,type='saida',category='Outros')]};page.locator('#import-file').set_input_files({'name':'qa.json','mimeType':'application/json','buffer':json.dumps(fixture).encode()});wait_for(page,'document.querySelector(".toast")?.textContent.includes("Backup restaurado")')
  def test(name,fn):
   try:fn();checks.append({'name':name,'status':'ok'})
   except Exception as e:checks.append({'name':name,'status':'fail','detail':str(e)[:700]})
  restore('Compra antiga');tab('lancamentos')
  def focus():
   page.fill('#entry-search [name=text]','antiga');page.click('#entry-search .primary');assert page.locator('#records').get_by_text('Compra antiga').is_visible();assert page.locator('#entry-search .primary').evaluate('e=>document.activeElement===e'),'foco perdido após aplicar';page.locator('#entry-search [name=text]').focus();page.keyboard.press('Enter');assert page.locator('#entry-search [name=text]').evaluate('e=>document.activeElement===e'),'foco perdido após Enter'
  test(f'Pesquisa preserva foco {w}px',focus)
  def cleared():
   restore('Nova base');tab('lancamentos');assert page.locator('#entry-search [name=text]').input_value()=='','filtro de texto da base anterior mantido';assert page.locator('#records').get_by_text('Nova base').is_visible();assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1');page.screenshot(path=str(out.parent/f'RC38-lancamentos-{w}.png'),full_page=True)
  test(f'Restauração limpa consulta anterior {w}px',cleared)
  def settings():
   tab('ajustes');assert page.locator('.settings-group > summary .settings-icon .ui-icon').count()==4;open_group(page,'#settings-appearance');page.select_option('#theme-picker','dark');assert page.locator('#settings-appearance').get_attribute('open') is not None;page.select_option('#theme-picker','light');assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1');page.screenshot(path=str(out.parent/f'RC38-ajustes-{w}.png'),full_page=True)
  test(f'Ajustes: ícones e tema {w}px',settings);page.close()
 b.close()
r={'buildSha256':hashlib.sha256(build.read_bytes()).hexdigest(),'scope':'Chromium DOM, armazenamento em memória','checks':checks,'pageErrors':errors};out.write_text(json.dumps(r,ensure_ascii=False,indent=2));print(json.dumps(r,ensure_ascii=False));sys.exit(bool(errors or any(x['status']!='ok' for x in checks)))
