from playwright.sync_api import sync_playwright
from browser_helpers import open_group, instrumented_html, wait_for
from pathlib import Path
import json,hashlib
import os
root=Path(os.environ.get('CED_OUTPUT','dist'));root.mkdir(parents=True,exist_ok=True);base=Path(__file__).resolve().parent.parent/'baseline/Contas-em-Dia-v1.7.0-RC17-Homologacao.html';new=root/'Contas-em-Dia-v1.7.0-RC41-Homologacao.html';results=[];errors=[]
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=__import__('os').environ.get('CED_CHROMIUM') or __import__('shutil').which('chromium'),args=['--no-sandbox']);c=b.new_context(viewport={'width':1536,'height':731},locale='pt-BR');page=c.new_page();page.set_default_timeout(2000);page.on('pageerror',lambda e:errors.append(str(e)))
 def run(name,fn):
  try:fn();results.append({'name':name,'status':'ok'})
  except Exception as e:results.append({'name':name,'status':'fail','detail':str(e)[:500]})
  print(results[-1],flush=True)
 def load(path):
  html=path.read_text().replace('if (!supportsPwaOrigin() && location.protocol === "file:") {','if (true) {',1).replace('<div id="app"></div>','<div id="app"></div><script>Object.defineProperty(window,"localStorage",{value:(()=>{const m=new Map();return {getItem:k=>m.has(k)?m.get(k):null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k)}})()});</script>',1)
  page.set_content(instrumented_html(html),wait_until='domcontentloaded');page.wait_for_selector('nav',timeout=6000)
 def tab(t):page.locator(f'nav [data-tab="{t}"]').click()
 def before():
  load(base);page.set_viewport_size({'width':390,'height':844});tab('agenda');page.locator('[data-date]').nth(12).click();assert not page.locator('dialog[open]').count();page.screenshot(path=str(root/'RC17-agenda-antes.png'),full_page=True)
 run('RC17: clique não abre detalhe dedicado',before)
 run('RC37: boot com armazenamento de teste',lambda:load(new))
 if not page.locator('nav').count():
  print('BOOT FAILED',page.locator('body').inner_text(),flush=True)
 else:
  def day(w,h):
   page.set_viewport_size({'width':w,'height':h});tab('agenda');button=page.locator('[data-date]').nth(12);date=button.get_attribute('data-date');button.click();dialog=page.locator('#day-detail');assert dialog.is_visible(),"dialog invisível";assert 'Nenhum lançamento neste dia' in dialog.inner_text(),"estado vazio ausente";box=dialog.bounding_box();assert box['x']>=-1 and box['y']>=-1 and box['x']+box['width']<=w+1 and box['y']+box['height']<=h+1,box;page.keyboard.press('Escape');dialog.wait_for(state='hidden');wait_for(page, '(d)=>document.activeElement.dataset.date===d',arg=date)
  for w,h in [(320,740),(360,800),(390,844),(768,1024),(1024,600),(1366,768),(1440,900),(844,390)]:run(f'calendário dia 13, Escape e foco {w}x{h}',lambda w=w,h=h:day(w,h))
  def create():
   page.set_viewport_size({'width':390,'height':844});tab('agenda');page.locator('[data-date]').nth(12).click();page.click('#add-day');form=page.locator('#entry-form');print('FORM',form.evaluate('(e)=>[...e.elements].map(x=>[x.name,x.type,x.value])'),flush=True);form.locator('[name=title]').fill('Café QA');form.locator('[name=amount]').fill('12.34');form.locator('[name=type]').select_option('saida');form.locator('[name=status]').select_option('realizado');form.locator('button.primary').click();wait_for(page, '!document.querySelector("#editor").open');assert page.locator('#day-detail').is_visible();assert 'Café QA' in page.locator('#day-detail').inner_text();page.screenshot(path=str(root/'RC37-agenda-mobile.png'),full_page=True);page.click('#close-day')
  run('agenda: criação e detalhe atualizado',create)
  def search():
   if page.locator('#editor').is_visible():page.keyboard.press('Escape')
   if page.locator('#day-detail').is_visible():page.click('#close-day')
   tab('lancamentos');page.fill('#entry-search [name=text]','cafe');page.click('#entry-search .primary');assert 'Café QA' in page.locator('#records').inner_text();page.fill('#entry-search [name=text]','inexistente');page.click('#entry-search .primary');assert 'Café QA' not in page.locator('#records').inner_text();page.click('#clear-entry-search');assert 'Café QA' in page.locator('#records').inner_text()
  run('busca sem acentos, resultado vazio e limpar',search)
  def amount_filter():
   tab('lancamentos');open_group(page, '#entry-advanced');page.fill('#entry-search [name=amount]','12.34');page.click('#entry-search .primary');assert 'Café QA' in page.locator('#records').inner_text();page.fill('#entry-search [name=amount]','12.35');page.click('#entry-search .primary');assert 'Café QA' not in page.locator('#records').inner_text();page.click('#clear-entry-search')
  run('busca por centavos exatos',amount_filter)
  def withdrawal():
   tab('investimentos');open_group(page, '#portfolio-account-tools');page.fill('#portfolio-account [name=name]','CDB QA');page.click('#portfolio-account .primary');page.wait_for_selector('#portfolio-event',state='attached');open_group(page, '#portfolio-event-tools');page.fill('#portfolio-event [name=amount]','100');page.click('#portfolio-event .primary');wait_for(page, 'document.querySelector("[data-patrimony=position]").textContent.includes("100,00")');page.select_option('#portfolio-event [name=type]','resgate');page.fill('#portfolio-event [name=amount]','20');page.click('#portfolio-event .primary');wait_for(page, 'document.querySelector("[data-patrimony=position]").textContent.includes("80,00")');tab('lancamentos');page.select_option('#filter','entrada');assert 'Resgate' not in page.locator('#records').inner_text();page.select_option('#filter','resgate');assert 'Resgate para o caixa' in page.locator('#records').inner_text();page.click('#clear-entry-search')
  run('resgate não é receita externa; filtro e carteira',withdrawal)
  def exports():
   tab('relatorios');page.click('#report-generate');page.wait_for_selector('.report-results');
   for kind in ['pdf','csv']:
    with page.expect_download(timeout=5000) as d:page.click('#report-'+kind)
    d.value.save_as(str(root/('RC41-relatorio-sintetico.'+kind)))
  run('PDF e CSV reais gerados pela interface',exports)
  def archive():
   tab('investimentos');page.on('dialog',lambda d:d.accept());page.click('[data-position-archive]');assert page.locator('[data-position-archive]').get_attribute('data-archived')=='false';open_group(page, '#portfolio-event-tools');page.select_option('#portfolio-event [name=type]','resgate');page.fill('#portfolio-event [name=amount]','80');page.click('#portfolio-event .primary');wait_for(page, 'document.querySelector("[data-patrimony=position]").textContent.includes("0,00")');page.click('[data-position-archive]');page.wait_for_selector('[data-archived=true]');assert not page.locator('#portfolio-event').count();assert page.locator('[data-invest-delete]').count()==3;assert all(x.is_disabled() for x in page.locator('[data-invest-delete]').all());page.click('[data-position-archive]');page.wait_for_selector('#portfolio-event',state='attached');assert page.locator('[data-archived=false]').count()==1
  run('carteira: arquivo bloqueado com saldo, histórico preservado e reativação',archive)
  def transfer():
   tab('investimentos');open_group(page, '#portfolio-account-tools');page.fill('#portfolio-account [name=name]','Reserva QA');page.fill('#portfolio-account [name=target]','100');page.click('#portfolio-account .primary');wait_for(page, 'document.querySelectorAll("#portfolio-event [name=accountId] option").length===2');open_group(page, '#portfolio-event-tools');page.select_option('#portfolio-event [name=accountId]',label='CDB QA');page.select_option('#portfolio-event [name=type]','abertura');page.fill('#portfolio-event [name=amount]','50');page.click('#portfolio-event .primary');wait_for(page, 'document.querySelector("[data-patrimony=position]").textContent.includes("50,00")');cash=page.locator('[data-patrimony=cash]').inner_text();page.select_option('#portfolio-event [name=accountId]',label='CDB QA');page.select_option('#portfolio-event [name=type]','transferencia');assert page.locator('#portfolio-destination').is_visible();page.select_option('#portfolio-event [name=destinationId]',label='Reserva QA');page.fill('#portfolio-event [name=amount]','12.34');page.click('#portfolio-event .primary');wait_for(page, 'document.body.textContent.includes("CDB QA → Reserva QA")');assert page.locator('[data-patrimony=position]').inner_text().endswith('50,00');assert page.locator('[data-patrimony=cash]').inner_text()==cash;assert page.locator('progress').get_attribute('value')=='1234';page.set_viewport_size({'width':1366,'height':768});page.evaluate('window.scrollTo(0,0)');page.wait_for_timeout(100);page.screenshot(path=str(root/'RC37-carteira-desktop.png'),full_page=True);page.set_viewport_size({'width':390,'height':844});page.screenshot(path=str(root/'RC37-carteira-mobile.png'),full_page=True)
  run('transferência real entre contas: caixa e meta conciliados',transfer)
  def charts():
   page.set_viewport_size({'width':1366,'height':768});tab('resumo');assert page.locator('.cash-plot').is_visible();assert page.locator('[data-daily-balance]').count()==1;page.locator('.chart-details summary').click();assert page.locator('.chart-table').is_visible();assert page.locator('.chart-table .spread').count()>0;page.locator('.chart-details summary').click();assert page.locator('.dashboard-goals progress').get_attribute('value')=='1234';page.evaluate('window.scrollTo(0,0)');page.wait_for_timeout(100);page.screenshot(path=str(root/'RC37-resumo-desktop.png'),full_page=True);page.set_viewport_size({'width':390,'height':844});assert page.evaluate('document.documentElement.scrollWidth <= innerWidth+1');page.screenshot(path=str(root/'RC37-resumo-mobile.png'),full_page=True)
  run('dashboard: gráficos, tabela acessível, metas e layout',charts)
  def settings():
   tab('ajustes');ids=['theme-picker','palette-picker','export','export-encrypted','export-verified','import','history-backup','check-update','open-diagnostics','link-file','test-alert-sound'];assert all(page.locator('#'+i).count()==1 for i in ids);assert 'IndexedDB transacional' not in page.locator('main').inner_text();open_group(page, '#settings-system');page.click('#open-diagnostics');page.wait_for_selector('#settings-back');page.click('#settings-back');page.wait_for_selector('#theme-picker',state='attached');page.screenshot(path=str(root/'RC37-ajustes-desktop.png'),full_page=True)
  page.set_viewport_size({'width':1366,'height':768});run('Ajustes: ações únicas e acesso ao diagnóstico',settings)
  def sidebar_scroll():
   page.set_viewport_size({'width':1366,'height':500});tab('ajustes');open_group(page, '#settings-data');open_group(page, '#settings-system');page.evaluate('window.scrollTo(0,document.body.scrollHeight)');assert page.evaluate('scrollY')>0;tab('resumo');assert page.evaluate('scrollY')==0;assert page.locator('nav [data-tab=resumo]').bounding_box()['y']<160;assert page.locator('main h1').bounding_box()['y']<180
  run('sidebar: trocar módulo após rolar reinicia conteúdo e menu no topo',sidebar_scroll)
  def nav(w,h,t):
   page.set_viewport_size({'width':w,'height':h});tab(t);assert page.locator('main h1').is_visible();assert page.evaluate('document.documentElement.scrollWidth <= innerWidth+1');assert page.locator('nav [aria-current=page]').bounding_box()['height']>0
  for w,h in [(320,740),(390,844),(1024,500),(1440,900)]:
   for t in ('resumo','lancamentos','agenda','limites','relatorios','investimentos','ajustes'):run(f'navegação {w}x{h} {t}',lambda w=w,h=h,t=t:nav(w,h,t))
  def palette(palette,scheme):
   tab('ajustes');open_group(page, '#settings-appearance');page.select_option('#palette-picker',palette);wait_for(page, '(p)=>document.documentElement.dataset.palette===p',arg=palette);page.select_option('#theme-picker',scheme);wait_for(page, '(s)=>document.documentElement.dataset.scheme===s',arg=scheme);assert page.evaluate('document.documentElement.scrollWidth <= innerWidth+1')
  for pal in ['esmeralda','midnight','ocean','minimal','slate']:
   for scheme in ['light','dark']:run(f'paleta {pal} {scheme}',lambda pal=pal,scheme=scheme:palette(pal,scheme))
  def keyboard_nav():
   page.set_viewport_size({'width':320,'height':740});tab('resumo');button=page.locator('nav [data-tab=agenda]');button.focus();assert page.evaluate('document.activeElement.dataset.tab')=='agenda';page.keyboard.press('Enter');assert page.locator('main h1').is_visible();assert page.locator('nav [aria-current=page]').get_attribute('data-tab')=='agenda'
  run('teclado: foco e ativação do calendário',keyboard_nav)
  def month_metrics():
   for w,h in [(320,740),(390,844),(1024,500),(1440,900)]:
    page.set_viewport_size({'width':w,'height':h});tab('resumo');cards=page.locator('.month-cards .card');assert cards.count()==4;assert 'Resgates' in cards.last.inner_text();assert page.evaluate('document.documentElement.scrollWidth <= innerWidth+1');boxes=[e.bounding_box() for e in cards.all()];assert boxes[0]['x']<boxes[1]['x'];assert boxes[0]['y']==boxes[1]['y'];assert all(x['width']>0 and x['height']>0 for x in boxes)
  run('Resumo: quatro fluxos separados, grade compacta sem overflow',month_metrics)
  def xss_import():
   import json
   tab('ajustes');payload='<img src=x onerror="window.__cedXss=1">';d={'version':1,'revision':0,'limits':{},'categories':['Outros'],'items':[{'id':'id" onclick="window.__cedXss=1','title':payload,'category':'Outros','type':'entrada','cents':100,'date':'2026-12-01','status':'realizado'}]};page.locator('#import-file').set_input_files({'name':'qa-hostil.json','mimeType':'application/json','buffer':json.dumps(d).encode()});page.wait_for_timeout(300);tab('lancamentos');assert payload in page.locator('#records').inner_text();assert page.locator('#records img').count()==0;assert page.evaluate('window.__cedXss===undefined');assert page.locator('[data-edit]').count()==1;assert page.locator('[data-edit]').get_attribute('onclick') is None
  run('importação: conteúdo HTML e atributo hostis permanecem texto',xss_import)
  def reject_conflicting_backup():
   tab('ajustes');i={'id':'serie','title':'Conta QA','type':'saida','cents':100,'date':'2026-01-31','category':'Outros','status':'previsto','recurringId':'serie'};series={'id':'serie','title':'Conta QA','type':'saida','cents':100,'anchor':'2026-01-31','category':'Outros','paused':False,'endedAt':None,'excluded':[]};d={'version':1,'revision':0,'limits':{},'categories':['Outros'],'items':[i,{**i,'id':'serie:2026-01-31'}],'recurring':[series]};page.locator('#import-file').set_input_files({'name':'qa-duplicado.json','mimeType':'application/json','buffer':json.dumps(d).encode()});wait_for(page, 'document.querySelector(".toast")?.textContent.includes("Ocorrência de recorrência duplicada")');tab('lancamentos');assert page.locator('[data-edit]').count()==1;assert 'Conta QA' not in page.locator('#records').inner_text();assert '<img src=x' in page.locator('#records').inner_text()
  run('importação inválida: rejeita duplicidade e preserva dados anteriores',reject_conflicting_backup)

  def persistence():
   page.reload();page.wait_for_selector('nav');tab('lancamentos');assert 'Café QA' in page.locator('#records').inner_text();print('IDB',page.evaluate('indexedDB.databases()'),flush=True)
  # Persistência real permanece bloqueada; não substituir por mock.
  page.set_viewport_size({'width':1440,'height':900});tab('agenda');page.locator('[data-date]').nth(12).click();page.screenshot(path=str(root/'RC37-agenda-desktop.png'),full_page=True)
 b.close()
report={'buildSha256':hashlib.sha256(new.read_bytes()).hexdigest(),'environment':'Chromium Playwright DOM real, adaptador de armazenamento em memória apenas no harness; não valida IndexedDB, origem ou SW','checks':results,'pageErrors':errors};(root/'RC41-interface.json').write_text(json.dumps(report,ensure_ascii=False,indent=2));print(json.dumps({'ok':sum(x['status']=='ok' for x in results),'fail':[x for x in results if x['status']=='fail'],'errors':errors},ensure_ascii=False),flush=True)
