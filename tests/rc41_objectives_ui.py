"""Fluxos de objetivo reais no DOM; armazenamento em memória, nunca prova de origem."""
import hashlib,json,sys,os,shutil
from pathlib import Path
from playwright.sync_api import sync_playwright
from browser_helpers import load_visual_mock,open_group,wait_for
build=Path(sys.argv[1]);out=Path(sys.argv[2]);checks=[];errors=[]
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ.get('CED_CHROMIUM') or shutil.which('chromium'),args=['--no-sandbox'])
 for w in (320,390,1366):
  page=b.new_page(viewport={'width':w,'height':844},locale='pt-BR');page.set_default_timeout(5000);page.on('pageerror',lambda e:errors.append(str(e)));page.on('dialog',lambda d:d.accept());load_visual_mock(page,build);page.wait_for_selector('nav')
  def test(name,fn):
   try:fn();checks.append({'name':f'{name} {w}px','status':'ok'})
   except Exception as e:checks.append({'name':f'{name} {w}px','status':'fail','detail':str(e)[:700]})
  def create():
   page.locator('nav [data-tab=investimentos]').click();open_group(page,'#portfolio-account-tools');f=page.locator('#portfolio-account');f.locator('[name=name]').fill('CDB viagem');f.locator('[name=goal]').fill('Viagem');f.locator('[name=target]').fill('1000');f.locator('[name=goalKind]').select_option('sonho');f.locator('[name=goalDeadline]').fill('2028-12-31');f.locator('.primary').click();wait_for(page,'document.querySelector("[data-objective-kind=sonho] .objective-record")?.textContent.includes("Viagem")');g=page.locator('[data-objective-kind=sonho]');assert g.locator('progress').get_attribute('value')=='0';assert '31/12/2028' in g.inner_text();assert page.locator('[data-patrimony=position]').inner_text().endswith('0,00');assert page.locator('[data-patrimony=cash]').inner_text().endswith('0,00')
  test('Cadastro e classificação sem dinheiro fictício',create)
  def movement():
   open_group(page,'#portfolio-event-tools');f=page.locator('#portfolio-event');f.locator('[name=type]').select_option('abertura');f.locator('[name=amount]').fill('250');f.locator('.primary').click();wait_for(page,'document.querySelector("[data-objective-kind=sonho] progress")?.value===25000');g=page.locator('[data-objective-kind=sonho]');assert '25%' in g.inner_text();assert '750,00' in g.inner_text();assert page.locator('[data-patrimony=total]').inner_text().endswith('250,00');assert page.locator('[data-patrimony=cash]').inner_text().endswith('0,00');assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
  test('Posição inicial reflete o progresso e não altera caixa',movement)
  def edit():
   g=page.locator('[data-objective-kind=sonho]');g.locator('[data-objective-edit]').click();f=page.locator('#portfolio-account');assert f.is_visible();assert f.locator('[name=name]').evaluate('e=>e===document.activeElement');assert f.locator('[name=goalKind]').input_value()=='sonho';assert f.locator('[name=goalDeadline]').input_value()=='2028-12-31';f.locator('[name=goalKind]').select_option('reserva');f.locator('[name=goalDeadline]').fill('');f.locator('.primary').click();wait_for(page,'document.querySelector("[data-objective-kind=reserva] progress")?.value===25000');assert page.locator('[data-objective-kind=sonho] progress').count()==0;assert page.locator('[data-patrimony=position]').inner_text().endswith('250,00');page.locator('.objectives-panel').scroll_into_view_if_needed();page.screenshot(path=str(out.parent/f'RC41-objetivos-{w}.png'));page.locator('nav [data-tab=resumo]').click();assert page.locator('.dashboard-goals progress').get_attribute('value')=='25000';assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
  test('Edição, foco, mudança de grupo e conciliação com Resumo',edit)
  page.close()
 b.close()
r={'buildSha256':hashlib.sha256(build.read_bytes()).hexdigest(),'scope':'Chromium DOM, armazenamento em memória','checks':checks,'pageErrors':errors};out.write_text(json.dumps(r,ensure_ascii=False,indent=2));print(json.dumps(r,ensure_ascii=False));sys.exit(bool(errors or any(x['status']!='ok' for x in checks)))
