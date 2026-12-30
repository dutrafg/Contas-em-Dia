"""Inspeção em Chromium real, dados isolados, medições comparativas e Axe."""
import json, os, pathlib, threading, time, statistics, gzip
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from playwright.sync_api import sync_playwright, expect
from datetime import datetime
root=pathlib.Path.cwd();ev=root/'evidence-r70';ev.mkdir(exist_ok=True)
state={'dir':root/'dist'}
class Handler(SimpleHTTPRequestHandler):
    def __init__(self,*args,**kwargs):super().__init__(*args,directory=str(state['dir']),**kwargs)
    def log_message(self,*args):pass
    def end_headers(self):self.send_header('Cache-Control','no-store');super().end_headers()
server=ThreadingHTTPServer(('127.0.0.1',4181),Handler)
threading.Thread(target=server.serve_forever,daemon=True).start()
result={'performance':{},'a11y':[],'errors':[]}
def bytes_build(folder):
    assets=list((folder/'assets').glob('*'))
    initial=[f for f in assets if f.name.startswith(('index-','vendor-','storage-'))]
    return {'initialRaw':sum(f.stat().st_size for f in initial),'initialGzip':sum(len(gzip.compress(f.read_bytes())) for f in initial),'totalAssetsRaw':sum(f.stat().st_size for f in assets)}
try:
  with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path=os.environ['PLAYWRIGHT_CHROMIUM_EXECUTABLE'],args=['--no-sandbox'])
    for rev,d in [('R62',root.parent/'contas-r62-baseline/dist'),('R70',root/'dist')]:
      state['dir']=d;times=[]
      for _ in range(5):
        c=b.new_context(viewport={'width':390,'height':844},service_workers='block')
        p=c.new_page(); t=time.perf_counter();p.goto('http://127.0.0.1:4181/',wait_until='domcontentloaded');expect(p.get_by_text('Saldo livre para gastar',exact=True)).to_be_visible(timeout=10000);times.append(round((time.perf_counter()-t)*1000,1));c.close()
      result['performance'][rev]={'timesMs':times,'medianMs':statistics.median(times),**bytes_build(d)}
    state['dir']=root/'dist'
    axe=os.environ['AXE_JS']
    for width,theme in [(390,'light'),(1440,'light'),(390,'dark'),(1440,'dark')]:
      c=b.new_context(viewport={'width':width,'height':844},color_scheme=theme)
      p=c.new_page();p.clock.set_fixed_time(datetime(2027,1,26,15));p.on('pageerror',lambda e:result['errors'].append(str(e)))
      p.goto('http://127.0.0.1:4181/');expect(p.get_by_text('Saldo livre para gastar',exact=True)).to_be_visible()
      p.add_script_tag(path=axe)
      nav=p.get_by_role('navigation',name='Navegação inferior') if width<768 else p.locator('aside')
      for tela in ['Início','Registros','Cartões','Investimentos','Estatística']:
        nav.get_by_role('button',name=tela,exact=True).click();expect(p.get_by_role('heading',name=tela,exact=True).first).to_be_visible()
        if tela=='Registros': p.get_by_role('tab',name='Orçamentos').click()
        if tela=='Estatística':
          expect(p.get_by_role('button',name='Relatório mensal PDF')).to_be_visible()
          p.get_by_role('button',name=__import__('re').compile('Agenda financeira')).click()
          expect(p.get_by_role('heading',name='Calendário financeiro')).to_be_visible()
        p.wait_for_timeout(250)
        p.screenshot(path=str(ev/f'{theme}-{width}-{tela}.png'),full_page=True)
        a=p.evaluate("async()=>{const a=await axe.run({runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa']}});return {passes:a.passes.length,violations:a.violations.map(v=>({id:v.id,impact:v.impact,nodes:v.nodes.map(n=>({target:n.target,summary:n.failureSummary}))})),incomplete:a.incomplete.length}}")
        result['a11y'].append({'theme':theme,'width':width,'screen':tela,**a});print(width,tela,len(a['violations']),flush=True)
      c.close()
    b.close()
except Exception as e:result['failure']=str(e)
finally:
    (ev/'visual-performance.json').write_text(json.dumps(result,ensure_ascii=False,indent=2)); server.shutdown()
print(result['performance'],flush=True)
raise SystemExit(1 if result.get('failure') else 0)
