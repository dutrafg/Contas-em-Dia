"""Exercita o IndexedDB em arquivo e HTTP com dados sintéticos descartáveis."""
from pathlib import Path
import functools
import http.server
import json
import os
import shutil
import sys
import threading
from playwright.sync_api import sync_playwright


ROOT = Path(sys.argv[1]).resolve()
RESULTS = []
SERVER = http.server.ThreadingHTTPServer(
    ('127.0.0.1', 0),
    functools.partial(http.server.SimpleHTTPRequestHandler, directory=str(ROOT / 'pwa')),
)


def verify_storage(page):
    """Confirma persistência após reabertura e atomicidade de um abort sintético."""
    return page.evaluate('''async () => {
      const name = `ced-qa-${Math.random().toString(36).slice(2)}`;
      const open = () => new Promise((resolve, reject) => {
        const req = indexedDB.open(name, 1);
        req.onupgradeneeded = () => req.result.createObjectStore('probe');
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
      const wait = tx => new Promise((resolve, reject) => {
        tx.oncomplete = resolve;
        tx.onabort = () => reject(tx.error || Error('Transação cancelada'));
        tx.onerror = () => reject(tx.error || Error('Transação falhou'));
      });
      const read = db => new Promise((resolve, reject) => {
        const req = db.transaction('probe').objectStore('probe').get('saved');
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
      let db;
      try {
        db = await open();
        let tx = db.transaction('probe', 'readwrite');
        const committed = wait(tx);
        tx.objectStore('probe').put({cents: 12345, marker: 'committed'}, 'saved');
        await committed;
        tx = db.transaction('probe', 'readwrite');
        const cancelled = wait(tx).then(() => false, () => true);
        tx.objectStore('probe').put({cents: 99999, marker: 'aborted'}, 'saved');
        tx.abort();
        const aborted = await cancelled;
        db.close();
        db = await open();
        const saved = await read(db);
        if (!aborted || saved?.cents !== 12345 || saved?.marker !== 'committed')
          throw Error('Falha de persistência ou atomicidade');
        return {write: 'ok', abort: 'ok', reopen: 'ok'};
      } finally {
        if (db) db.close();
        await new Promise((resolve, reject) => {
          const req = indexedDB.deleteDatabase(name);
          req.onsuccess = resolve;
          req.onerror = () => reject(req.error);
          req.onblocked = () => reject(Error('Remoção bloqueada'));
        });
      }
    }''')


threading.Thread(target=SERVER.serve_forever, daemon=True).start()
try:
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(
            executable_path=os.environ.get('CED_CHROMIUM') or shutil.which('chromium'),
            args=['--no-sandbox'],
        )
        for url in (
            (ROOT / 'Contas-em-Dia-v1.7.0-RC41-Homologacao.html').as_uri(),
            f'http://127.0.0.1:{SERVER.server_port}/',
        ):
            page = browser.new_page()
            try:
                page.goto(url, timeout=8000)
                page.wait_for_selector('nav', timeout=6000)
                checks = verify_storage(page)
                RESULTS.append({'origin': 'file' if url.startswith('file:') else 'localhost',
                                'status': 'pass', 'indexedDB': checks})
            except Exception as error:
                RESULTS.append({'origin': 'file' if url.startswith('file:') else 'localhost',
                                'status': 'fail', 'detail': str(error)[:400]})
            finally:
                page.close()
        browser.close()
finally:
    SERVER.shutdown()

(ROOT / 'native-origin.json').write_text(json.dumps(RESULTS, ensure_ascii=False, indent=2))
print(json.dumps(RESULTS, ensure_ascii=False))
if any(item['status'] != 'pass' for item in RESULTS) or len(RESULTS) != 2:
    sys.exit(1)
