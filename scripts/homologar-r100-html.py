"""HTML independente offline em file://, com banco separado da PWA."""
from playwright.sync_api import sync_playwright,expect
from pathlib import Path
import os,json,sys
from datetime import datetime
res={'checks':[],'errors':[]}
path=Path(sys.argv[1]).resolve().as_uri()
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=os.environ['PLAYWRIGHT_CHROMIUM_EXECUTABLE'],args=['--no-sandbox'])
 c=b.new_context(offline=True,viewport={'width':390,'height':844});p=c.new_page();p.clock.set_fixed_time(datetime(2027,1,26,15));p.on('pageerror',lambda e:res['errors'].append(str(e)))
 p.goto(path);expect(p.get_by_text('Saldo livre para gastar',exact=True)).to_be_visible(timeout=15000)
 res['checks'].append({'name':'HTML file:// offline abriu','status':'PASS','title':p.title()})
 p.get_by_role('button',name='Novo lançamento rápido').click();d=p.get_by_role('dialog');d.get_by_label('Valor').fill('41,25');d.get_by_label('Descrição (opcional)').fill('Inspeção isolada');d.get_by_role('button',name='Salvar',exact=True).click();expect(d).to_have_count(0)
 p.reload();nav=p.get_by_role('navigation',name='Navegação inferior');nav.get_by_role('button',name='Registros',exact=True).click();expect(p.get_by_text('Inspeção isolada',exact=True)).to_be_visible()
 dbs=p.evaluate('async()=>await indexedDB.databases()');assert any(d['name']=='ContasEmDia2027InspecaoR80DB' for d in dbs) and not any(d['name']=='ContasEmDia2027DB' for d in dbs)
 res['checks'].append({'name':'Gravação e reabertura no banco separado','status':'PASS','dbs':dbs})
 nav.get_by_role('button',name='Estatística',exact=True).click();expect(p.get_by_role('button',name='Relatório mensal PDF')).to_be_visible()
 res['checks'].append({'name':'Estatística offline','status':'PASS'})
 b.close()
assert not res['errors']
Path('evidence/html-inspection-r100.json').write_text(json.dumps(res,ensure_ascii=False,indent=2));print(res)
