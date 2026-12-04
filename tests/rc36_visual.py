"""Orçamento e relatório: DOM Chromium, com armazenamento em memória de teste."""
import hashlib,json,sys,os,shutil
from pathlib import Path
from playwright.sync_api import sync_playwright
from browser_helpers import load_visual_mock,open_group
build=Path(sys.argv[1]);out=Path(sys.argv[2]);checks=[];errors=[]
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ.get('CED_CHROMIUM') or shutil.which('chromium'),args=['--no-sandbox'])
 for w in (320,390,1366):
  page=b.new_page(viewport={'width':w,'height':844},locale='pt-BR');page.set_default_timeout(3500);page.on('pageerror',lambda e:errors.append(str(e)));page.on('dialog',lambda d:d.accept());load_visual_mock(page,build);page.wait_for_selector('nav')
  date=page.evaluate('''()=>{const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`}''')
  fixture={'version':1,'revision':0,'categories':['Outros','Mercado'],'limits':{'Mercado':100},'items':[{'id':'real','title':'QA pago','category':'Mercado','date':date,'type':'saida','status':'realizado','cents':2500},{'id':'plan','title':'QA previsto','category':'Mercado','date':date,'type':'saida','status':'previsto','cents':9000}]}
  page.locator('nav [data-tab=ajustes]').click();open_group(page,'#settings-data');page.locator('#import-file').set_input_files({'name':'qa.json','mimeType':'application/json','buffer':json.dumps(fixture).encode()});page.get_by_text('Backup restaurado',exact=False).first.wait_for()
  def test(name,fn):
   try:fn();checks.append({'name':name,'status':'ok'})
   except Exception as e:checks.append({'name':name,'status':'fail','detail':str(e)[:700]})
  def budget():
   for tab in ('limites','resumo'):
    page.locator(f'nav [data-tab={tab}]').click();warning=page.locator('.budget-projection-warning');assert warning.count()==1;assert '15,00' in warning.inner_text();assert '25%' in page.locator('.budget-usage-heading').inner_text();assert 'Dentro do limite' in page.locator('.budget-usage-heading').inner_text();assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
   page.locator('nav [data-tab=limites]').click();
   if w<=520:
    field=page.locator('#add-category-form input').bounding_box();button=page.locator('#add-category-form button').bounding_box();assert 0<=button['y']-field['y']-field['height']<=30,(field,button)
   page.locator('.toast.show').wait_for(state='hidden',timeout=5000);page.screenshot(path=str(out.parent/f'RC36-limites-{w}.png'),full_page=True)
  test(f'Orçamento previsto separado do realizado {w}px',budget)
  def report():
   page.locator('nav [data-tab=relatorios]').click();page.click('#report-generate');page.wait_for_selector('#report-snapshot');closing=page.locator('.report-closing');assert closing.count()==1;assert '-R$' in closing.inner_text() or '-R$' in closing.inner_text().replace('\u00a0',' ');assert closing.locator('strong.red').count()==1;assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
   if w<=760:
    assert abs(closing.bounding_box()['width']-page.locator('.report-summary').bounding_box()['width'])<2
    table=page.locator('.report-table[aria-label="Lançamentos filtrados"]');assert table.evaluate('e=>e.scrollWidth>e.clientWidth');assert table.locator('td').first.evaluate("e=>getComputedStyle(e).whiteSpace==='nowrap'");assert page.locator('.report-scroll-hint').is_visible();table.evaluate('e=>e.scrollLeft=e.scrollWidth');assert table.evaluate('e=>e.scrollLeft>0');table.evaluate('e=>e.scrollLeft=0')
   page.screenshot(path=str(out.parent/f'RC36-relatorios-{w}.png'),full_page=True)
  test(f'Fechamento negativo destacado {w}px',report);page.close()
 b.close()
r={'buildSha256':hashlib.sha256(build.read_bytes()).hexdigest(),'scope':'Chromium DOM, armazenamento em memória','checks':checks,'pageErrors':errors};out.write_text(json.dumps(r,ensure_ascii=False,indent=2));print(json.dumps(r,ensure_ascii=False));sys.exit(bool(errors or any(x['status']!='ok' for x in checks)))
