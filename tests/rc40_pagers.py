"""Paginação compartilhada com dados sintéticos e Chromium DOM em memória."""
import hashlib,json,sys,os,shutil
from pathlib import Path
from playwright.sync_api import sync_playwright
from browser_helpers import load_visual_mock,open_group,wait_for
build=Path(sys.argv[1]);out=Path(sys.argv[2]);checks=[];errors=[]
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ.get('CED_CHROMIUM') or shutil.which('chromium'),args=['--no-sandbox'])
 for w in (320,390,1366):
  page=b.new_page(viewport={'width':w,'height':844},locale='pt-BR');page.set_default_timeout(4000);page.on('pageerror',lambda e:errors.append(str(e)));page.on('dialog',lambda d:d.accept());load_visual_mock(page,build);page.wait_for_selector('nav')
  date=page.evaluate('''()=>{const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`}''')
  fixture={'version':1,'revision':0,'categories':['Outros'],'limits':{},'items':[dict(id=f'qa{i}',title=f'Compra {i:03}',date=date,status='realizado',cents=1250,type='saida',category='Outros') for i in range(101)]}
  page.locator('nav [data-tab=ajustes]').click();open_group(page,'#settings-data');page.locator('#import-file').set_input_files({'name':'qa.json','mimeType':'application/json','buffer':json.dumps(fixture).encode()});wait_for(page,'document.querySelector(".toast")?.textContent.includes("Backup restaurado")')
  def test(name,fn):
   try:fn();checks.append({'name':name,'status':'ok'})
   except Exception as e:checks.append({'name':name,'status':'fail','detail':str(e)[:500]})
  def pager(kind):
   nxt=page.locator(f'[data-{kind}-page="1"]');nxt.focus();page.keyboard.press('Enter');status=page.locator(f'#{kind}-page-status');assert status.count()==1,'status ausente';assert status.evaluate('e=>document.activeElement===e'),'foco perdido';assert '51–100 de 101' in status.inner_text();page.locator(f'[data-{kind}-page="2"]').click();assert '101–101 de 101' in status.inner_text();assert status.evaluate('e=>document.activeElement===e');assert page.locator(f'[data-{kind}-page="3"]').is_disabled();assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1');status.scroll_into_view_if_needed();page.screenshot(path=str(out.parent/f'RC40-{kind}-{w}.png'));page.locator(f'[data-{kind}-page="1"]').click();assert '51–100 de 101' in status.inner_text()
  def day():
   page.locator('nav [data-tab=agenda]').click();page.click('#calendar-today');page.click('#view-day');pager('day')
  test(f'Agenda: paginação e foco {w}',day)
  if page.locator('#day-detail').count() and page.locator('#day-detail').is_visible():page.click('#close-day')
  def report():
   page.locator('nav [data-tab=relatorios]').click();page.click('#report-generate');page.wait_for_selector('#report-snapshot');pager('report')
  test(f'Relatórios: paginação e foco {w}',report);page.close()
 b.close()
r={'buildSha256':hashlib.sha256(build.read_bytes()).hexdigest(),'scope':'Chromium DOM, armazenamento em memória','checks':checks,'pageErrors':errors};out.write_text(json.dumps(r,ensure_ascii=False,indent=2));print(json.dumps(r,ensure_ascii=False));sys.exit(bool(errors or any(x['status']!='ok' for x in checks)))
