"""Exercita o PWA e o IndexedDB reais em loopback com perfil descartável."""
import argparse
import csv
from decimal import Decimal
import hashlib
import http.server
import json
import os
from pathlib import Path
import shutil
import threading
from tempfile import TemporaryDirectory

from playwright.sync_api import sync_playwright
from browser_helpers import open_group, wait_for

parser = argparse.ArgumentParser()
parser.add_argument("baseline", type=Path)
parser.add_argument("candidate", type=Path)
args = parser.parse_args()
current = args.baseline.resolve() / "pwa"
candidate = args.candidate.resolve()
checks = []
errors = []


class Preview(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()


def serve(*params, **kwargs):
    return Preview(*params, directory=str(current), **kwargs)


def check(name, action):
    try:
        details = action()
        checks.append({"name": name, "status": "ok", "details": details})
    except Exception as error:
        checks.append({"name": name, "status": "fail", "detail": str(error)})


def add_entry(page, title):
    page.locator('nav [data-tab="lancamentos"]').click()
    page.locator("#new").click()
    form = page.locator("#entry-form")
    form.locator("[name=title]").fill(title)
    form.locator("[name=amount]").fill("12.34")
    form.locator("[name=type]").select_option("saida")
    form.locator("[name=status]").select_option("realizado")
    form.locator("button.primary").click()


def contents(page):
    return page.evaluate("""async () => {
      const opened = indexedDB.open('contas-em-dia-finance-v1');
      const db = await new Promise((ok, fail) => {
        opened.onsuccess = () => ok(opened.result);
        opened.onerror = () => fail(opened.error);
      });
      try {
        const tx = db.transaction(['state', 'items', 'history']);
        const requests = [
          tx.objectStore('state').get('head'),
          tx.objectStore('items').getAll(),
          tx.objectStore('history').getAllKeys()
        ];
        const [head, entries, history] = await Promise.all(requests.map(r =>
          new Promise((ok, fail) => {
            r.onsuccess = () => ok(r.result);
            r.onerror = () => fail(r.error);
          })
        ));
        return {revision: head.revision, entries, history};
      } finally { db.close(); }
    }""")


def boot(page, version):
    page.goto(origin, wait_until="domcontentloaded")
    page.wait_for_selector("nav")
    assert version in page.locator(".brand small").inner_text()


def initial_write():
    boot(page, "1.7.0-rc.33")
    wait_for(page, "Boolean(navigator.serviceWorker.controller)")
    add_entry(page, "Café nativo QA")
    wait_for(page, "!document.querySelector('#editor').open")
    baseline = contents(page)
    assert len(baseline["entries"]) == 1 and baseline["entries"][0]["cents"] == 1234
    page.reload()
    page.wait_for_selector("nav")
    assert contents(page) == baseline
    return {"revision": baseline["revision"], "entries": 1, "cents": 1234}


def update():
    global current
    before = contents(page)
    other_cache = "contas-em-dia-1.7.0-rc.33-/outro/"
    page.evaluate("key => caches.open(key).then(() => true)", other_cache)
    current = candidate / "pwa"
    page.evaluate("async () => (await navigator.serviceWorker.ready).update()")
    wait_for(page, "navigator.serviceWorker.getRegistration().then(r => !!r.waiting)")
    page.reload()
    assert "rc.33" in page.locator(".brand small").inner_text()
    page.evaluate("""async () => {
      const reg = await navigator.serviceWorker.ready;
      reg.waiting.postMessage({type: 'ACTIVATE_UPDATE'});
    }""")
    wait_for(page, """async () => (await caches.keys())
      .includes('contas-em-dia-1.7.0-rc.35-/') && !(await caches.keys())
      .includes('contas-em-dia-1.7.0-rc.33-/')""")
    boot(page, "1.7.0-rc.35")
    assert contents(page) == before
    names = page.evaluate("caches.keys()")
    assert other_cache in names
    return {"cache": names, "retainedRevision": before["revision"]}


def offline_reopen():
    before = contents(page)
    context.set_offline(True)
    try:
        page.reload()
        page.wait_for_selector("nav")
        reopened = context.new_page()
        boot(reopened, "1.7.0-rc.35")
        assert not reopened.evaluate("navigator.onLine")
        assert contents(reopened) == before == contents(page)
        reopened.close()
    finally:
        context.set_offline(False)
    return {"retainedRevision": before["revision"], "entries": len(before["entries"])}


def conflict():
    stale = context.new_page()
    boot(stale, "1.7.0-rc.35")
    before = contents(page)
    page.reload()
    page.wait_for_selector("nav")
    add_entry(page, "Compra concorrente QA")
    wait_for(page, "!document.querySelector('#editor').open")
    winner = contents(page)
    assert winner["revision"] == before["revision"] + 1
    add_entry(stale, "Gravação antiga QA")
    stale.get_by_text("Conflito:", exact=False).first.wait_for()
    assert contents(stale) == winner
    stale.close()
    return {"initialRevision": before["revision"], "finalRevision": winner["revision"],
            "entryCount": len(winner["entries"])}


def transaction_atomicity(quota=False):
    before = contents(page)
    session = context.new_cdp_session(page)
    target = origin.rstrip("/")
    # O caso de quota usa um banco descartável: mesmo um commit inesperado
    # não pode alterar os registros usados nos demais testes.
    try:
        if quota:
            page.evaluate("""async () => {
              const req = indexedDB.open('ced-qa-quota-transaction', 1);
              req.onupgradeneeded = () => {
                req.result.createObjectStore('state');
                req.result.createObjectStore('items', {keyPath:'id'});
              };
              const db = await new Promise((ok, fail) => {
                req.onsuccess = () => ok(req.result); req.onerror = () => fail(req.error);
              });
              try {
                const tx = db.transaction(['state','items'], 'readwrite');
                tx.objectStore('state').put({revision: 1}, 'head');
                tx.objectStore('items').put({id:'qa-seed', cents:1234});
                await new Promise((ok, fail) => {tx.oncomplete = ok; tx.onabort = () => fail(tx.error);});
              } finally { db.close(); }
            }""")
            session.send("Storage.overrideQuotaForOrigin", {"origin": target, "quotaSize": 1})
            quota_report = session.send("Storage.getUsageAndQuota", {"origin": target})
        result = page.evaluate("""async quota => {
          const name = quota ? 'ced-qa-quota-transaction' : 'contas-em-dia-finance-v1';
          const req = indexedDB.open(name);
          const db = await new Promise((ok, fail) => {
            req.onsuccess = () => ok(req.result);
            req.onerror = () => fail(req.error);
          });
          try {
            const tx = db.transaction(['state', 'items'], 'readwrite');
            const outcome = new Promise(ok => {
              tx.oncomplete = () => ok('commit inesperado');
              tx.onabort = () => ok(tx.error?.name || 'AbortError');
            });
            tx.objectStore('state').put({revision: 999}, 'head');
            tx.objectStore('items').put({id: 'qa-quota', text: new Uint8Array(8_388_608)});
            if (!quota) tx.abort();
            const error = await outcome;
            const read = db.transaction(['state','items']);
            const head = read.objectStore('state').get('head');
            const row = read.objectStore('items').get('qa-quota');
            const seed = read.objectStore('items').get('qa-seed');
            const retained = await new Promise((ok, fail) => {
              read.oncomplete = () => ok({head: head.result ?? null, itemExists: row.result !== undefined, seed: seed.result ?? null});
              read.onabort = () => fail(read.error);
            });
            return {error, retained};
          } finally { db.close(); }
        }""", quota)
        assert contents(page) == before, "A base financeira de teste foi alterada"
        expected = "QuotaExceededError" if quota else "AbortError"
        if quota:
            result["quotaReported"] = quota_report.get("quota")
            result["usageReported"] = quota_report.get("usage")
        assert result["error"] == expected, result
        if quota:
            assert result["retained"] == {"head": {"revision": 1}, "itemExists": False, "seed": {"id": "qa-seed", "cents": 1234}}, result
    finally:
        if quota:
            session.send("Storage.overrideQuotaForOrigin", {"origin": target})
            page.evaluate("""() => new Promise((ok, fail) => {
              const req = indexedDB.deleteDatabase('ced-qa-quota-transaction');
              req.onsuccess = ok; req.onerror = () => fail(req.error); req.onblocked = () => fail(Error('Banco de teste ocupado'));
            })""")
        session.detach()
    return {"nativeError": result["error"], "retainedRevision": before["revision"], "isolatedQuotaDatabase": quota}


def orphaned_records(corrupt=False):
    before = contents(page)
    result = page.evaluate("""async corrupt => {
      const open = indexedDB.open('contas-em-dia-finance-v1');
      const db = await new Promise((ok, fail) => {
        open.onsuccess = () => ok(open.result);
        open.onerror = () => fail(open.error);
      });
      try {
        const tx = db.transaction('state', 'readwrite');
        const state = tx.objectStore('state');
        const head = state.get('head');
        if (corrupt) state.put({revision: 0, invalid: true}, 'head');
        else state.delete('head');
        return await new Promise((ok, fail) => {
          tx.oncomplete = () => ok(head.result);
          tx.onabort = () => fail(tx.error);
        });
      } finally { db.close(); }
    }""", corrupt)
    assert result["revision"] == before["revision"]
    page.reload()
    page.get_by_text("Não foi possível abrir o armazenamento financeiro", exact=False).wait_for()
    surviving = page.evaluate("""async () => {
      const open = indexedDB.open('contas-em-dia-finance-v1');
      const db = await new Promise((ok, fail) => {
        open.onsuccess = () => ok(open.result);
        open.onerror = () => fail(open.error);
      });
      try {
        const tx = db.transaction(['state', 'items', 'history']);
        const requests = [tx.objectStore('state').get('head'),
          tx.objectStore('items').getAll(), tx.objectStore('history').getAllKeys()];
        const [head, entries, history] = await Promise.all(requests.map(req =>
          new Promise((ok, fail) => {
            req.onsuccess = () => ok(req.result);
            req.onerror = () => fail(req.error);
          })
        ));
        return {hasHead: head !== undefined, entries, history};
      } finally { db.close(); }
    }""")
    assert surviving == {"hasHead": corrupt, "entries": before["entries"], "history": before["history"]}
    with page.expect_download() as event:
        page.get_by_role("button", name="Baixar cópia de recuperação").click()
    recovery = json.loads(Path(event.value.path()).read_text())
    assert recovery["format"] == "ced-recuperacao-indexeddb-v1"
    assert sorted((row["value"] for row in recovery["tables"]["items"]), key=lambda x: x["id"]) == sorted(
        before["entries"], key=lambda x: x["id"])
    assert [row["key"] for row in recovery["tables"]["history"]] == before["history"]
    assert any(row["key"] == "head" for row in recovery["tables"]["state"]) == corrupt
    page.get_by_role("button", name="Tentar novamente").click()
    page.get_by_role("heading", name="Não foi possível abrir o armazenamento financeiro").wait_for()
    page.evaluate("""async head => {
      const request = indexedDB.open('contas-em-dia-finance-v1');
      const db = await new Promise((ok, fail) => {
        request.onsuccess = () => ok(request.result);
        request.onerror = () => fail(request.error);
      });
      try {
        await new Promise((ok, fail) => {
          const tx = db.transaction('state', 'readwrite');
          tx.objectStore('state').put(head, 'head');
          tx.oncomplete = ok;
          tx.onabort = () => fail(tx.error);
        });
      } finally { db.close(); }
    }""", result)
    page.reload()
    page.wait_for_selector("nav")
    assert contents(page) == before
    return {"entriesRetained": len(surviving["entries"]), "historyRetained": len(surviving["history"])}


def financial_reconciliation(scale=1):
    def tab(name):
        page.locator(f'nav [data-tab="{name}"]').click()

    def displayed(selector, cents):
        value = f"{Decimal(cents * scale) / 100:,.2f}".translate(str.maketrans(",.", ".,"))
        target = page.locator(selector)
        target.wait_for()
        assert value in target.inner_text(), (selector, target.inner_text(), value)

    today = page.evaluate("""() => {
      const d = new Date();
      return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'),
              String(d.getDate()).padStart(2, '0')].join('-');
    }""")
    fixture = {
        "version": 1, "revision": 0, "categories": ["Outros", "Mercado"], "limits": {"Mercado": 50 * scale},
        "items": [
            {"id": "salario", "title": "Salário QA", "category": "Outros", "date": today,
             "cents": 20000 * scale, "type": "entrada", "status": "realizado"},
            {"id": "compra", "title": "Compra QA", "category": "Mercado", "date": today,
             "cents": 1234 * scale, "type": "saida", "status": "realizado"},
            {"id": "planejada", "title": "Compra prevista QA", "category": "Mercado", "date": today,
             "cents": 555 * scale, "type": "saida", "status": "previsto"},
        ],
    }
    confirm_import = lambda dialog: dialog.accept()
    page.on("dialog", confirm_import)
    try:
        tab("ajustes")
        page.locator("#import-file").set_input_files({
            "name": "conciliacao.json", "mimeType": "application/json", "buffer": json.dumps(fixture).encode(),
        })
        page.get_by_text("Backup restaurado", exact=False).first.wait_for()
    finally:
        page.remove_listener("dialog", confirm_import)

    tab("investimentos")
    for name in ("Carteira QA", "Reserva QA"):
        open_group(page, "#portfolio-account-tools")
        page.locator('#portfolio-account [name=name]').fill(name)
        page.locator('#portfolio-account .primary').click()
        wait_for(page, "(label) => [...document.querySelectorAll('#portfolio-event [name=accountId] option')].some(o => o.label === label)", arg=name)
    stale = context.new_page()
    boot(stale, "1.7.0-rc.35")
    stale.locator('nav [data-tab="investimentos"]').click()
    open_group(page, "#portfolio-event-tools")
    open_group(stale, "#portfolio-event-tools")
    for kind, amount, expected in (("aporte", 50, 5000), ("resgate", 20, 3000),
                                    ("transferencia", 10, 3000)):
        revision = contents(page)["revision"]
        page.locator('#portfolio-event [name=accountId]').select_option(label="Carteira QA")
        page.locator('#portfolio-event [name=type]').select_option(kind)
        if kind == "transferencia":
            page.locator('#portfolio-event [name=destinationId]').select_option(label="Reserva QA")
        page.locator('#portfolio-event [name=amount]').fill(str(amount * scale))
        page.locator('#portfolio-event .primary').click()
        wait_for(page, "() => !document.querySelector('#portfolio-event [name=amount]').value")
        assert contents(page)["revision"] == revision + 1
        displayed('[data-patrimony=position]', expected)
    winner = contents(page)
    stale.locator('#portfolio-event [name=accountId]').select_option(label="Carteira QA")
    stale.locator('#portfolio-event [name=type]').select_option("aporte")
    stale.locator('#portfolio-event [name=amount]').fill("1")
    stale.locator('#portfolio-event .primary').click()
    stale.get_by_text("Conflito:", exact=False).first.wait_for()
    assert contents(stale) == winner
    stale.close()
    displayed('[data-patrimony=cash]', 15766)
    displayed('[data-patrimony=total]', 18766)

    tab("resumo")
    displayed("[data-cash-available]", 15766)
    displayed(".forecast-card strong", 15211)
    tab("lancamentos")
    page.get_by_text("Resgate para o caixa", exact=False).first.wait_for()
    tab("agenda")
    page.locator(f'[data-date="{today}"]').click()
    day = "#day-detail "
    for key, value in (("entrada", 20000), ("saida", 1234), ("investimento", 5000), ("resgate", 2000)):
        displayed(f'{day}[data-day-total="{key}"] strong', value)
    displayed(f'{day}[data-day-total="saida"] small', 555)
    page.keyboard.press("Escape")
    tab("limites")
    displayed("main", 1234)
    displayed("main", 555)
    tab("relatorios")
    page.locator("#report-generate").click()
    displayed("[data-report-total=closing]", 15766)
    displayed("[data-report-total=projected]", 15211)
    with page.expect_download() as export:
        page.locator("#report-csv").click()
    with Path(export.value.path()).open(encoding="utf-8-sig", newline="") as source:
        rows = list(csv.DictReader(source, delimiter=";"))
    assert len(rows) == 5
    flows = {
        (row["tipo"], row["situação"]): Decimal(row["fluxo_brl"].replace(",", "."))
        for row in rows
    }
    assert sum(value for (_, status), value in flows.items() if status == "realizado") == Decimal("157.66") * scale, flows
    assert sum(flows.values()) == Decimal("152.11") * scale, flows
    page.reload()
    page.wait_for_selector("nav")
    displayed("[data-cash-available]", 15766)
    return {"balance": 15766 * scale, "forecast": 15211 * scale, "position": 3000 * scale,
            "equity": 18766 * scale, "concurrentPortfolioWriteRejected": True,
            "csvRows": len(rows), "revision": contents(page)["revision"]}


def native_local_quota():
    local = context.new_page()
    html = next(candidate.glob("*Homologacao.html"))
    local.goto(html.as_uri())
    local.wait_for_selector("nav")
    add_entry(local, "Antes da quota QA")
    wait_for(local, "!document.querySelector('#editor').open")
    outcome = local.evaluate("""() => {
      const before = localStorage.getItem('contas-em-dia-v1');
      let fill = '';
      let detected = null;
      for (let step = 2 ** 22; step >= 1; step >>= 1) {
        try {
          const candidate = fill + 'x'.repeat(step);
          localStorage.setItem('ced-qa-quota-fill', candidate);
          fill = candidate;
        } catch (error) { detected = error.name; }
      }
      return {before, detected};
    }""")
    try:
        assert outcome["detected"] == "QuotaExceededError"
        add_entry(local, "Durante a quota QA")
        local.get_by_text("Sem espaço disponível para salvar", exact=False).wait_for()
        assert local.evaluate("localStorage.getItem('contas-em-dia-v1')") == outcome["before"]
    finally:
        local.evaluate("localStorage.removeItem('ced-qa-quota-fill')")
        local.close()
    return {"storage": "localStorage em file://", "error": outcome["detected"], "primaryPreserved": True}


def csp():
    result = page.evaluate("""async () => {
      const violation = new Promise(resolve => {
        document.addEventListener('securitypolicyviolation',
          e => resolve(e.effectiveDirective), {once: true});
      });
      const script = document.createElement('script');
      script.textContent = 'globalThis.cedUnexpectedScript = true;';
      document.head.append(script);
      return {directive: await Promise.race([
        violation, new Promise(resolve => setTimeout(() => resolve(null), 500))
      ]), executed: globalThis.cedUnexpectedScript === true};
    }""")
    assert result == {"directive": "script-src-elem", "executed": False}, result
    return result


def quarantine_recovery():
    local_page = context.new_page()
    local_page.on("dialog", lambda dialog: dialog.accept())
    html = next(candidate.glob("*Homologacao.html"))
    local_page.goto(html.as_uri())
    local_page.wait_for_selector("nav")
    local_page.evaluate("""() => {
      const key = 'contas-em-dia-v1';
      localStorage.removeItem(key);
      localStorage.setItem(key + '-corrompido', 'Cópia original sintética');
    }""")
    local_page.reload()
    local_page.locator(".load-warning").wait_for()
    assert local_page.locator("#download-corrupt").is_enabled()
    assert local_page.evaluate("localStorage.getItem('contas-em-dia-v1') === null")
    local_page.locator('nav [data-tab="ajustes"]').click()
    fixture = {"version": 1, "revision": 0, "categories": ["Outros"], "limits": {}, "items": []}
    local_page.locator("#import-file").set_input_files({
        "name": "recuperacao-qa.json", "mimeType": "application/json",
        "buffer": json.dumps(fixture).encode(),
    })
    local_page.get_by_text("Backup restaurado", exact=False).first.wait_for()
    assert local_page.evaluate("""() => {
      const key = 'contas-em-dia-v1';
      return localStorage.getItem(key + '-pre-restore') === 'Cópia original sintética'
        && localStorage.getItem(key + '-corrompido') === null
        && JSON.parse(localStorage.getItem(key)).items.length === 0;
    }""")
    local_page.close()
    return {"medium": "file://", "quarantinePreservedInHistory": True}


server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), serve)
origin = f"http://127.0.0.1:{server.server_port}/"
threading.Thread(target=server.serve_forever, daemon=True).start()
try:
    with TemporaryDirectory(prefix="ced-native-") as profile, sync_playwright() as playwright:
        executable = os.environ.get("CED_CHROMIUM") or shutil.which("chromium")
        context = playwright.chromium.launch_persistent_context(
            profile, executable_path=executable, args=["--no-sandbox"], locale="pt-BR"
        )
        version = context.new_cdp_session(context.pages[0]).send("Browser.getVersion")["product"]
        page = context.new_page()
        page.set_default_timeout(6000)
        page.on("pageerror", lambda error: errors.append(str(error)))
        check("IndexedDB real: gravação e reabertura na RC33", initial_write)
        check("SW real: atualização RC33 para RC35 preserva a base", update)
        check("SW real: recarga e segunda aba offline", offline_reopen)
        check("IndexedDB real: conflito entre abas preserva a gravação vencedora", conflict)
        check("IndexedDB real: aborto explícito reverte duas tabelas", transaction_atomicity)
        check("CSP: scripts inline alheios à build são bloqueados", csp)
        check("IndexedDB real: quota aborta transação entre duas tabelas",
              lambda: transaction_atomicity(quota=True))
        # Caso o navegador ignore a quota sobrescrita, use uma nova origem para órfãos.
        origin = origin.replace("127.0.0.1", "localhost")
        boot(page, "1.7.0-rc.35")
        check("Conciliação nativa: carteira, caixa, agenda, orçamento e CSV", financial_reconciliation)
        check("Conciliação nativa: carteira concorrente e valores altos",
              lambda: financial_reconciliation(scale=1_000_000))
        add_entry(page, "Registro órfão QA")
        wait_for(page, "!document.querySelector('#editor').open")
        check("IndexedDB real: metadados ausentes preservam registros órfãos", orphaned_records)
        check("IndexedDB real: cópia com metadados corrompidos", lambda: orphaned_records(corrupt=True))
        check("HTML local: restauração explícita preserva quarentena", quarantine_recovery)
        check("HTML local: quota real preserva a base", native_local_quota)
        context.close()
finally:
    server.shutdown()
report = {
    "browser": version,
    "origin": f"http://127.0.0.1:{server.server_port}/",
    "orphanOrigin": origin,
    "assets": {p.name: hashlib.sha256(p.read_bytes()).hexdigest()
               for p in sorted((candidate / "pwa").iterdir())},
    "checks": checks,
    "pageErrors": errors,
}
(candidate / "native-browser.json").write_text(json.dumps(report, ensure_ascii=False, indent=2))
print(json.dumps(report, ensure_ascii=False, indent=2))
raise SystemExit(any(c["status"] != "ok" for c in checks) or bool(errors))
