from pathlib import Path
import json,sys,threading,http.server,functools
from playwright.sync_api import sync_playwright
root=Path(sys.argv[1]).resolve(); results=[]
server=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(http.server.SimpleHTTPRequestHandler,directory=str(root/'pwa')));threading.Thread(target=server.serve_forever,daemon=True).start()
try:
 with sync_playwright() as p:
  b=p.chromium.launch(executable_path=__import__('os').environ.get('CED_CHROMIUM') or __import__('shutil').which('chromium'),args=['--no-sandbox']); page=b.new_page()
  for url in [(root/'Contas-em-Dia-v1.7.0-RC41-Homologacao.html').as_uri(),f'http://127.0.0.1:{server.server_port}/']:
   try:
    page.goto(url,timeout=8000);page.wait_for_selector('nav',timeout=6000);results.append({'url':url,'status':'reachable','indexedDB':page.evaluate('typeof indexedDB'), 'serviceWorker':page.evaluate('typeof navigator.serviceWorker')})
   except Exception as e:results.append({'url':url,'status':'blocked','detail':str(e)[:400]})
  b.close()
finally:server.shutdown()
(root/'native-origin.json').write_text(json.dumps(results,ensure_ascii=False,indent=2));print(results)
