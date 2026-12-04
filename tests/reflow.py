"""Reflow por viewport CSS equivalente ao zoom. Não substitui zoom físico do navegador."""
from playwright.sync_api import sync_playwright
from browser_helpers import instrumented_html, wait_for
from pathlib import Path
import json,sys,hashlib
build=Path(sys.argv[1]);out=Path(sys.argv[2]);checks=[];errors=[]
html=build.read_text().replace('if (!supportsPwaOrigin() && location.protocol === "file:") {','if (true) {',1).replace('<div id="app"></div>','<div id="app"></div><script>Object.defineProperty(window,"localStorage",{value:(()=>{const m=new Map();return {getItem:k=>m.has(k)?m.get(k):null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k)}})()});</script>',1)
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=__import__('os').environ.get('CED_CHROMIUM') or __import__('shutil').which('chromium'),args=['--no-sandbox']);page=b.new_page(viewport={'width':1366,'height':768},locale='pt-BR');page.set_default_timeout(3000);page.on('pageerror',lambda e:errors.append(str(e)));page.on('dialog',lambda d:d.accept());page.set_content(instrumented_html(html));page.wait_for_selector('nav')
 def tab(t):page.locator(f'nav [data-tab="{t}"]').click()
 tab('ajustes')
 payload={'version':1,'revision':0,'limits':{'Mercado':999999999},'categories':['Outros','Mercado','Categoria de teste com texto longo e acentos'], 'items':[{'id':str(i),'title':'Lançamento com descrição extensa '+('W'*55),'type':'entrada' if i%2==0 else 'saida','category':'Mercado','date':'2026-12-01','status':'realizado','cents':99999999900} for i in range(30)]}
 page.locator('#import-file').set_input_files({'name':'qa-extremos.json','mimeType':'application/json','buffer':json.dumps(payload).encode()});wait_for(page, 'document.querySelector(".toast")?.textContent.includes("Backup restaurado")');tab('lancamentos');assert page.locator('[data-edit]').count()==30, 'fixture de 30 lançamentos não foi carregada';assert '999.999.999,00' in page.locator('#records').inner_text()
 tabs=['resumo','lancamentos','agenda','limites','relatorios','investimentos','ajustes']
 for w,h in [(1366,768),(1093,614),(911,512),(683,384),(320,568),(390,844),(844,390)]:
  page.set_viewport_size({'width':w,'height':h})
  for t in tabs:
   try:
    tab(t);page.wait_for_selector('main h1');
    if t=='relatorios':page.locator('#report-generate').click();page.wait_for_selector('[data-report-total=closing]')
    data=page.evaluate("""() => {
      const bad = [];
      const uncontained = (element) => {
        const r = element.getBoundingClientRect();
        return r.left < -1 || r.right > innerWidth + 1;
      };
      for (const element of document.querySelectorAll('main button, main input:not([type=hidden]), main select')) {
        const r = element.getBoundingClientRect();
        if (!r.width || !r.height || getComputedStyle(element).visibility === 'hidden' ||
            element.closest('.report-table')) continue;
        if (uncontained(element)) bad.push(element.innerText || element.name || element.id);
      }
      const nav = document.querySelector('nav');
      if (uncontained(nav)) bad.push('Navegação');
      const initialScroll = nav.scrollLeft;
      for (const button of nav.querySelectorAll('button')) {
        // Confere alcance real no menu de uma linha em vez de exigir todos os itens à vista.
        if (nav.scrollWidth > nav.clientWidth) {
          const offset = button.getBoundingClientRect().left - nav.getBoundingClientRect().left;
          nav.scrollLeft += offset - (nav.clientWidth - button.offsetWidth) / 2;
        }
        if (uncontained(button)) bad.push(button.innerText);
      }
      nav.scrollLeft = initialScroll;
      return {scroll: document.documentElement.scrollWidth, bad};
    }""")
    assert data['scroll']<=w+1 and not data['bad'],data
    assert page.locator('nav [aria-current=page]').count()==1
    checks.append({'name':f'{w}x{h} {t}','status':'ok'})
   except Exception as e:checks.append({'name':f'{w}x{h} {t}','status':'fail','detail':str(e)[:500]})
   if w in [1366,390] and out.name.endswith('after.json'):
    page.wait_for_timeout(80);page.screenshot(path=str(out.parent/f'RC30-{t}-{w}.png'),full_page=True,animations='disabled')
 b.close()
result={'buildSha256':hashlib.sha256(build.read_bytes()).hexdigest(),'scope':'49 verificações de reflow CSS, dados sintéticos extremos, Chromium/armazenamento simulado; não zoom nativo nem auditoria WCAG integral','checks':checks,'pageErrors':errors};out.write_text(json.dumps(result,ensure_ascii=False,indent=2));print('total',len(checks),'falhas',[(x['name'],x.get('detail')) for x in checks if x['status']=='fail'],'erros',errors);sys.exit(bool(errors or any(x['status']=='fail' for x in checks)))
