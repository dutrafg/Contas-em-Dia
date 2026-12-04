"""Refinamentos RC35: DOM real, armazenamento sintético isolado."""
import hashlib,json,sys,os,shutil
from pathlib import Path
from playwright.sync_api import sync_playwright
from browser_helpers import instrumented_html
build=Path(sys.argv[1]);out=Path(sys.argv[2]);checks=[];errors=[]
html=build.read_text().replace('if (!supportsPwaOrigin() && location.protocol === "file:") {','if (true) {',1).replace('<div id="app"></div>','<div id="app"></div><script>Object.defineProperty(window,"localStorage",{value:(()=>{const m=new Map();return {getItem:k=>m.has(k)?m.get(k):null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k)}})()});</script>',1)
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ.get('CED_CHROMIUM') or shutil.which('chromium'),args=['--no-sandbox']);page=b.new_page(viewport={'width':390,'height':844},locale='pt-BR');page.set_default_timeout(3000);page.on('pageerror',lambda e:errors.append(str(e)));page.set_content(instrumented_html(html));page.wait_for_selector('nav')
 def test(name,fn):
  try:fn();checks.append({'name':name,'status':'ok'})
  except Exception as e:checks.append({'name':name,'status':'fail','detail':str(e)[:600]})
 def report():
  page.locator('nav [data-tab=relatorios]').click();page.click('#report-generate');page.wait_for_selector('#report-snapshot');assert 'Revisão' not in page.locator('#report-snapshot').inner_text();assert 'Consulta de' in page.locator('#report-snapshot').inner_text();assert page.locator('[data-report-total=closing]').is_visible()
 test('Relatórios: data de consulta sem revisão técnica',report)
 def portfolio(w):
  page.set_viewport_size({'width':w,'height':844});page.locator('nav [data-tab=investimentos]').click();a=page.locator('.portfolio-summary').bounding_box();z=page.locator('.portfolio-total').bounding_box();assert a and z;assert page.evaluate('document.documentElement.scrollWidth <= innerWidth+1');assert page.locator('[data-patrimony]').count()==3; cards=page.locator('.portfolio-summary .card').all(); assert abs(cards[0].bounding_box()['height']-cards[1].bounding_box()['height'])<2
  if w<=760:assert abs(a['width']-z['width'])<2,(a,z)
  else:assert z['width']<a['width']/2
  page.screenshot(path=str(out.parent/f'RC35-investimentos-{w}.png'),full_page=True)
 for w in (320,390,1366):test(f'Investimentos: hierarquia responsiva {w}px',lambda w=w:portfolio(w))
 b.close()
r={'buildSha256':hashlib.sha256(build.read_bytes()).hexdigest(),'checks':checks,'pageErrors':errors,'scope':'Chromium DOM, armazenamento em memória'};out.write_text(json.dumps(r,ensure_ascii=False,indent=2));print(json.dumps(r,ensure_ascii=False));sys.exit(bool(errors or any(x['status']!='ok' for x in checks)))
