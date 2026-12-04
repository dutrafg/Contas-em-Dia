from browser_helpers import open_group
"""Capturas comparáveis dos sete módulos no HTML distribuído, com base sintética."""
import argparse
from datetime import date
import hashlib
import json
import os
from pathlib import Path
import shutil

from playwright.sync_api import sync_playwright

parser = argparse.ArgumentParser()
parser.add_argument("original", type=Path)
parser.add_argument("candidate", type=Path)
parser.add_argument("output", type=Path)
parser.add_argument("--axe", type=Path)
args = parser.parse_args()
args.output.mkdir(parents=True, exist_ok=True)
modules = ("resumo", "lancamentos", "agenda", "limites", "investimentos", "relatorios", "ajustes")
day = str(date.today())
data = {
    "version": 1, "revision": 0, "categories": ["Outros", "Mercado"],
    "limits": {"Mercado": 600},
    "items": [
        {"id": "qa-salario", "title": "Salário de teste", "category": "Outros", "date": day,
         "cents": 325000, "type": "entrada", "status": "realizado"},
        {"id": "qa-mercado", "title": "Mercado da semana", "category": "Mercado", "date": day,
         "cents": 17534, "type": "saida", "status": "realizado"},
        {"id": "qa-previsto", "title": "Compra planejada", "category": "Mercado", "date": day,
         "cents": 9525, "type": "saida", "status": "previsto"},
    ],
}
checks = []
audit = {}
errors = {}
def axe_result(page):
    return page.evaluate("""async () => {
      const result = await axe.run({runOnly: {type: 'tag', values:
        ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']}});
      return {passes: result.passes.length, incomplete: result.incomplete.length,
        violations: result.violations.map(v => ({id: v.id, impact: v.impact,
          targets: v.nodes.map(n => n.target)}))};
    }""")


with sync_playwright() as playwright:
    browser = playwright.chromium.launch(
        executable_path=os.environ.get("CED_CHROMIUM") or shutil.which("chromium"),
        args=["--no-sandbox"],
    )
    browser_version = browser.version
    for tag, target in (("antes", args.original), ("depois", args.candidate)):
        context = browser.new_context(locale="pt-BR", color_scheme="light")
        page = context.new_page()
        errors[tag] = []
        page.on("pageerror", lambda error, key=tag: errors[key].append(str(error)))
        page.on("dialog", lambda dialog: dialog.accept())
        page.goto(target.resolve().as_uri())
        page.locator('nav [data-tab="ajustes"]').click()
        page.locator("#import-file").set_input_files(
            {"name": "visual-qa.json", "mimeType": "application/json",
             "buffer": json.dumps(data).encode()}
        )
        page.get_by_text("Backup restaurado", exact=False).first.wait_for()
        page.locator(".toast.show").wait_for(state="detached")
        if args.axe:
            page.evaluate("() => {" + args.axe.read_text() + "\n}")
        for width, height in ((1366, 768), (390, 844)):
            page.set_viewport_size({"width": width, "height": height})
            for module in modules:
                page.locator(f'nav [data-tab="{module}"]').click()
                if module == "relatorios":
                    page.locator("#report-generate").click()
                    page.locator(".report-results").wait_for()
                heading = page.locator("main h1")
                heading.wait_for()
                size = page.evaluate("""() => ({
                    screen: innerWidth, document: document.documentElement.scrollWidth
                })""")
                screenshot = args.output / f"{tag}-{module}-{width}.png"
                page.screenshot(path=str(screenshot), full_page=True)
                checks.append({
                    "build": tag, "module": module, "width": width, **size,
                    "status": "ok" if size["document"] <= width + 1 else "overflow",
                    "sha256": hashlib.sha256(screenshot.read_bytes()).hexdigest(),
                })
                if args.axe and width == 1366:
                    audit[f"{tag}-{module}"] = axe_result(page)
        if args.axe:
            for mode in ("light", "dark"):
                page.locator('nav [data-tab="ajustes"]').click()
                if page.locator("#settings-appearance").count():
                    open_group(page, "#settings-appearance")
                page.locator("#theme-picker").select_option(mode)
                for name, tab, opener, dialog in (
                    ("backup", "ajustes", "#export-encrypted", "dialog[open]"),
                    ("editor", "lancamentos", "#new", "#editor"),
                    ("dia", "agenda", "#view-day", "#day-detail"),
                ):
                    page.locator(f'nav [data-tab="{tab}"]').click()
                    if name == "backup" and page.locator("#settings-data").count():
                        open_group(page, "#settings-data")
                    page.locator(opener).click()
                    page.locator(dialog).wait_for()
                    audit[f"{tag}-{mode}-{name}"] = axe_result(page)
                    page.keyboard.press("Escape")
                    page.locator(dialog).wait_for(state="hidden")
        context.close()
    browser.close()

report = {"browser": browser_version, "fixture": data, "checks": checks, "axe": audit,
          "pageErrors": errors, "buildHashes": {
              "antes": hashlib.sha256(args.original.read_bytes()).hexdigest(),
              "depois": hashlib.sha256(args.candidate.read_bytes()).hexdigest(),
          }}
(args.output / "visual-audit.json").write_text(json.dumps(report, ensure_ascii=False, indent=2))
raise SystemExit(any(c["status"] != "ok" for c in checks) or any(errors.values()))
