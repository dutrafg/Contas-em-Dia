"""Resumo e Agenda: DOM Chromium, armazenamento sintético em memória."""
import hashlib,json,sys,os,shutil
from pathlib import Path
from playwright.sync_api import sync_playwright
from browser_helpers import load_visual_mock,open_group
build=Path(sys.argv[1]);out=Path(sys.argv[2]);checks=[];errors=[]
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ.get('CED_CHROMIUM') or shutil.which('chromium'),args=['--no-sandbox'])
 for w in (320,390,1366):
  page=b.new_page(viewport={'width':w,'height':844},locale='pt-BR');page.set_default_timeout(4000);page.on('pageerror',lambda e:errors.append(str(e)));page.on('dialog',lambda d:d.accept());load_visual_mock(page,build);page.wait_for_selector('nav')
  dates=page.evaluate('''()=>{const iso=d=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;const t=new Date(),a=new Date(t),b=new Date(t);a.setDate(a.getDate()-1);b.setDate(b.getDate()+1);return [iso(a),iso(t),iso(b)]}''')
  def item(id,title,date,status,cents,type='saida'):return dict(id=id,title=title,date=date,status=status,cents=cents,type=type,category='Outros')
  fixture={'version':1,'revision':0,'categories':['Outros'],'limits':{},'items':[item('late','QA vencido',dates[0],'previsto',200),item('actual','QA pago',dates[1],'realizado',2500),item('plan','QA amanhã',dates[2],'previsto',400),item('today','QA hoje',dates[1],'previsto',100)]}
  page.locator('nav [data-tab=ajustes]').click();open_group(page,'#settings-data');page.locator('#import-file').set_input_files({'name':'qa.json','mimeType':'application/json','buffer':json.dumps(fixture).encode()});page.get_by_text('Backup restaurado',exact=False).first.wait_for()
  def test(name,fn):
   try:fn();checks.append({'name':name,'status':'ok'})
   except Exception as e:checks.append({'name':name,'status':'fail','detail':str(e)[:700]})
  def resumo():
   page.locator('nav [data-tab=resumo]').click();assert page.locator('.commitments-overdue').get_by_text('QA vencido').is_visible();assert page.locator('.commitments-panel').get_by_text('QA amanhã').is_visible();assert page.locator('[data-cash-available].red').count()==1;assert page.locator('.forecast-card strong.red').count()==1;assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1');page.locator('.toast.show').wait_for(state='hidden',timeout=5000);page.screenshot(path=str(out.parent/f'RC37-resumo-{w}.png'),full_page=True)
  test(f'Resumo: vencidos e previsão separados {w}px',resumo)
  def agenda():
   page.locator('nav [data-tab=agenda]').click();page.click('#prev');page.click('#calendar-today');assert page.locator(f'[data-date="{dates[1]}"]').get_attribute('aria-pressed')=='true';assert page.locator('#calendar-today').evaluate('e=>document.activeElement===e');assert '25,00' in page.locator('.calendar-preview [data-day-net=realizado]').inner_text();assert '1,00' in page.locator('.calendar-preview [data-day-net=previsto]').inner_text();assert page.locator('.calendar-preview [data-day-net=realizado].red').count()==1;assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1');page.screenshot(path=str(out.parent/f'RC37-agenda-{w}.png'),full_page=True);page.click('#view-day');assert page.locator('#day-detail').is_visible();assert page.locator('#day-detail [data-day-net=realizado]').inner_text()==page.locator('.calendar-preview [data-day-net=realizado]').inner_text();page.click('#close-day')
  test(f'Agenda: hoje, foco e conciliação diária {w}px',agenda);page.close()
 b.close()
r={'buildSha256':hashlib.sha256(build.read_bytes()).hexdigest(),'scope':'Chromium DOM, armazenamento em memória','checks':checks,'pageErrors':errors};out.write_text(json.dumps(r,ensure_ascii=False,indent=2));print(json.dumps(r,ensure_ascii=False));sys.exit(bool(errors or any(x['status']!='ok' for x in checks)))
