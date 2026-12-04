"""Valida as cinco mudanças em três larguras na build HTML original."""
import hashlib
import json
import os
from pathlib import Path
import shutil
import sys

from playwright.sync_api import sync_playwright

from browser_helpers import load_visual_mock, open_group, wait_for

build = Path(sys.argv[1]).resolve()
output = Path(sys.argv[2])
mock = "--mock-storage" in sys.argv[3:]
results = []
errors = []
with sync_playwright() as playwright:
    browser = playwright.chromium.launch(
        executable_path=os.environ.get("CED_CHROMIUM") or shutil.which("chromium"),
        args=["--no-sandbox"],
    )
    for width, height in ((320, 740), (390, 844), (1366, 768)):
        context = browser.new_context(
            locale="pt-BR", viewport={"width": width, "height": height},
            has_touch=width < 760, reduced_motion="reduce",
        )
        page = context.new_page()
        page.set_default_timeout(3500)
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.on("dialog", lambda dialog: dialog.accept())
        if mock:
            load_visual_mock(page, build)
        else:
            page.goto(build.as_uri())
        page.locator("nav").wait_for()

        def tab(name):
            page.locator(f'nav [data-tab="{name}"]').click()

        def check(name, action):
            try:
                detail = action()
                results.append({"width": width, "name": name, "status": "ok", "detail": detail})
            except Exception as error:
                results.append({"width": width, "name": name, "status": "fail", "detail": str(error)})

        def navigation():
            tab("resumo")
            back = page.get_by_role("button", name="Ver módulos anteriores")
            forward = page.get_by_role("button", name="Ver mais módulos")
            if width <= 760:
                assert back.get_attribute("aria-disabled") == "true"
                assert forward.is_visible()
                forward.tap()
                wait_for(page, "document.querySelector('nav').scrollLeft > 0")
                for _ in range(6):
                    if forward.get_attribute("aria-disabled") == "true":
                        break
                    forward.click()
                    page.wait_for_timeout(40)
                assert forward.get_attribute("aria-disabled") == "true"
                assert back.get_attribute("aria-disabled") == "false"
                back.focus()
                page.keyboard.press("Enter")
                assert forward.get_attribute("aria-disabled") == "false"
                tab("ajustes")
                assert page.locator('[data-tab=ajustes]').evaluate(
                    "e => e.getBoundingClientRect().right <= e.closest('nav').getBoundingClientRect().right + 1")
            else:
                assert not page.locator("#nav-next").is_visible()
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1")

        def empty_states():
            tab("ajustes")
            open_group(page, "#settings-data")
            fixture = {"version": 1, "revision": 0, "categories": ["Outros"], "limits": {}, "items": []}
            page.locator("#import-file").set_input_files({
                "name": "vazio-qa.json", "mimeType": "application/json",
                "buffer": json.dumps(fixture).encode(),
            })
            page.get_by_text("Backup restaurado", exact=False).first.wait_for()
            for name, text in (
                ("resumo", "Nenhum lançamento previsto."),
                ("lancamentos", "Ainda não há lançamentos."),
                ("limites", "Nenhum limite configurado."),
                ("investimentos", "Carteira sem posições ativas."),
                ("relatorios", "Relatório pronto para consultar"),
            ):
                tab(name)
                assert page.locator(".empty-state").get_by_text(text, exact=True).is_visible(), (name, text)
            tab("agenda")
            page.locator("#view-day").click()
            assert page.locator("#day-detail .empty-state").is_visible()
            page.keyboard.press("Escape")
            tab("lancamentos")
            page.locator("#entry-search input[name=text]").fill("busca QA")
            page.locator("#entry-search .primary").click()
            assert page.locator("#records .empty-state").get_by_text("Nenhum lançamento encontrado.").is_visible()
            page.locator("#clear-entry-search").click()

        def seed_budget():
            today = page.evaluate("""() => {
              const d = new Date();
              return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'),
                      String(d.getDate()).padStart(2, '0')].join('-');
            }""")
            categories = ["Outros", "Transporte", "Mercado", "Lazer"]
            fixture = {
                "version": 1, "revision": 0, "categories": categories,
                "limits": {"Transporte": 100, "Mercado": 100, "Lazer": 100},
                "items": [
                    {"id": f"id-{idx}", "title": f"QA {category}", "date": today, "status": status,
                     "type": "saida", "category": category, "cents": cents}
                    for idx, (category, status, cents) in enumerate((
                        ("Transporte", "realizado", 2500), ("Transporte", "previsto", 5000),
                        ("Mercado", "realizado", 8000), ("Lazer", "realizado", 12500),
                    ))
                ],
            }
            tab("ajustes")
            open_group(page, "#settings-data")
            page.locator("#import-file").set_input_files({
                "name": "orcamento-qa.json", "mimeType": "application/json", "buffer": json.dumps(fixture).encode()
            })
            page.get_by_text("Backup restaurado", exact=False).first.wait_for()

        def report_filters():
            tab("relatorios")
            form = page.locator("#report-filter")
            assert not form.locator("[name=first]").is_visible()
            collapsed = form.bounding_box()["height"]
            form.locator("[name=mode]").select_option("custom")
            assert form.locator("[name=first]").evaluate("e => e === document.activeElement")
            assert form.bounding_box()["height"] > collapsed + 48
            form.locator("[name=category]").select_option("Mercado")
            form.locator("[name=status]").select_option("realizado")
            page.locator("#report-generate").click()
            page.locator(".report-results").wait_for()
            assert not form.locator("[name=first]").is_visible()
            assert form.locator(".report-filter-count").inner_text() == "2 ativos"
            assert "QA Mercado" in page.locator('[aria-label="Lançamentos filtrados"]').inner_text()
            assert "QA Lazer" not in page.locator('[aria-label="Lançamentos filtrados"]').inner_text()
            open_group(page, "#report-advanced")
            assert form.locator("[name=category]").input_value() == "Mercado"
            # Uma data apagada deve poder ser corrigida mesmo com os filtros recolhidos.
            form.locator("[name=first]").fill("")
            page.locator("#report-advanced-toggle").click()
            page.locator("#report-generate").click()
            assert form.locator("[name=first]").is_visible()
            return {"collapsedHeightPx": collapsed}

        def meters():
            tab("limites")
            for label, value, painted, status in (
                ("Transporte", 25, 25, "Dentro do limite"),
                ("Mercado", 80, 80, "Atenção"),
                ("Lazer", 125, 100, "Ultrapassado"),
            ):
                meter = page.get_by_role("meter", name=f"Limite mensal de {label}")
                assert meter.get_attribute("aria-valuetext").startswith(f"{value}% consumido")
                assert float(meter.get_attribute("aria-valuenow")) == painted
                assert meter.locator("..").get_by_text(status, exact=True).is_visible()
            forecast = page.get_by_role("meter", name="Limite mensal de Transporte").locator(".budget-forecast")
            assert forecast.evaluate("e => parseFloat(e.style.width)") == 50
            assert page.get_by_text("Excedente", exact=True).is_visible()

        def icons():
            tab("lancamentos")
            edit = page.get_by_role("button", name="Editar QA Mercado")
            add = page.get_by_role("button", name="Novo lançamento")
            for button in (edit, add):
                assert button.locator("svg").get_attribute("stroke-width") == "1.75"
                assert button.locator("svg").get_attribute("aria-hidden") == "true"
                assert button.bounding_box()["height"] >= 44
            edit.click()
            assert page.locator("#editor").is_visible()
            page.keyboard.press("Escape")

        check("Indicação lateral, toque e teclado", navigation)
        check("Estados vazios por módulo e busca sem resultados", empty_states)
        seed_budget()
        check("Relatórios compactos, filtros, consulta e validação", report_filters)
        check("Limites: realizado, previsto, atenção e excesso", meters)
        check("Ícones e botões com nomes acessíveis", icons)
        context.close()
    browser.close()

report = {"buildSha256": hashlib.sha256(build.read_bytes()).hexdigest(), "checks": results, "pageErrors": errors, "scope": "DOM com armazenamento em memória" if mock else "HTML em origem de arquivo"}
output.write_text(json.dumps(report, ensure_ascii=False, indent=2))
raise SystemExit(any(x["status"] != "ok" for x in results) or bool(errors))
