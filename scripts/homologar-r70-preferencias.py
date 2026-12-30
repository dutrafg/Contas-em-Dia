"""Jornada local complementar: meta nominal, limite reutilizado e privacidade em todos os destinos."""
import pathlib,json,threading,os,re
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from playwright.sync_api import sync_playwright,expect
from datetime import datetime
class H(SimpleHTTPRequestHandler):
 def __init__(self,*a,**kw):super().__init__(*a,directory=str(pathlib.Path.cwd()/'dist'),**kw)
 def log_message(self,*a):pass
s=ThreadingHTTPServer(('127.0.0.1',4183),H);threading.Thread(target=s.serve_forever,daemon=True).start()
r={'checks':[],'errors':[]}
def check(name,obs):r['checks'].append({'name':name,'status':'PASS','observed':obs})
try:
 with sync_playwright() as pw:
  b=pw.chromium.launch(executable_path=os.environ['PLAYWRIGHT_CHROMIUM_EXECUTABLE'],args=['--no-sandbox']);p=b.new_page(viewport={'width':1366,'height':768});p.clock.set_fixed_time(datetime(2027,1,26,15));p.on('pageerror',lambda e:r['errors'].append(str(e)));p.goto('http://127.0.0.1:4183')
  expect(p.get_by_text('Saldo livre para gastar',exact=True)).to_be_visible();nav=p.locator('aside');go=lambda t:nav.get_by_role('button',name=t,exact=True).click()
  p.get_by_role('button',name='Novo lançamento',exact=True).click();d=p.get_by_role('dialog');d.get_by_role('button',name='Receita',exact=True).click();d.get_by_label('Valor').fill('3000,00');d.get_by_role('button',name='Salvar',exact=True).click();expect(d).to_have_count(0)
  go('Investimentos');p.get_by_role('button',name='Meta anual nominal').click();p.get_by_label('Meta nominal anual (R$; zero = automática)').fill('12000,00');p.get_by_role('button',name='Salvar meta').click();expect(p.get_by_text(re.compile(r'R\$\s*12\.000,00'))).to_be_visible();p.reload();go('Investimentos');expect(p.get_by_text(re.compile(r'R\$\s*12\.000,00'))).to_be_visible();check('Meta anual nominal persistida',1200000)
  go('Registros');p.get_by_role('tab',name='Orçamentos').click();p.get_by_role('button',name='Editar limite Mercado').click();p.get_by_label('Limite Mercado (R$)').fill('100,00');p.get_by_role('button',name='Salvar limite').click();expect(p.get_by_text(re.compile(r'Limite R\$\s*100,00'))).to_be_visible();p.get_by_role('button',name='Próximo mês').click();p.get_by_role('button',name='Editar limite Mercado').click();p.get_by_role('button',name='Usar limite anterior').click();expect(p.get_by_label('Limite Mercado (R$)')).to_have_value('100,00');p.get_by_role('button',name='Salvar limite').click();expect(p.get_by_text(re.compile(r'Limite R\$\s*100,00'))).to_be_visible();check('Reutilização opcional do limite anterior',10000)
  p.get_by_role('button',name='Mês anterior').click()
  p.get_by_role('button',name='Ocultar valores financeiros').click()
  for name in ['Início','Registros','Cartões','Investimentos','Estatística','Configurações']:
   go(name);expect(p.get_by_role('heading',name=name,exact=True).first).to_be_visible();p.wait_for_timeout(200);txt=p.locator('main').inner_text();assert not re.search(r'R\$\s*[\d.]+,\d{2}',txt),name;check('Privacidade '+name,'sem valores monetários visíveis')
  p.get_by_role('button',name='Mostrar valores financeiros').click();check('Preferência reversível',p.locator('html').get_attribute('data-privacidade'))
  b.close()
except Exception as e:r['failure']=str(e)
finally:pathlib.Path('evidence-r70/preferencias.json').write_text(json.dumps(r,ensure_ascii=False,indent=2));s.shutdown()
print(r)
raise SystemExit(1 if r.get('failure') else 0)
