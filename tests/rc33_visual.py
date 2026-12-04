"""Regressão das sete prioridades visuais, com navegador e formulário reais."""
import hashlib
import json
import os
from pathlib import Path
import shutil
import sys

from playwright.sync_api import sync_playwright

from browser_helpers import load_visual_mock, open_group

build = Path(sys.argv[1]).resolve()
output = Path(sys.argv[2])
mock = "--mock-storage" in sys.argv[3:]
results = []
errors = []
modules = ("resumo", "lancamentos", "agenda", "limites", "investimentos", "relatorios", "ajustes")

with sync_playwright() as playwright:
    browser = playwright.chromium.launch(
        executable_path=os.environ.get("CED_CHROMIUM") or shutil.which("chromium"),
        args=["--no-sandbox"],
    )
    for width, height in ((320, 740), (390, 844), (1366, 768)):
        context = browser.new_context(locale="pt-BR", viewport={"width": width, "height": height})
        page = context.new_page()
        page.set_default_timeout(3000)
        page.on("pageerror", lambda error: errors.append(str(error)))
        if mock:
            load_visual_mock(page, build)
        else:
            page.goto(build.as_uri())
        page.locator("nav").wait_for()

        def tab(name):
            page.locator(f'nav [data-tab="{name}"]').click()
            assert page.locator("main").get_attribute("data-module") == name

        def check(name, action):
            try:
                action()
                results.append({"width": width, "name": name, "status": "ok"})
            except Exception as error:
                results.append({"width": width, "name": name, "status": "fail", "detail": str(error)})

        def navigation():
            for name in modules:
                tab(name)
                assert page.locator('nav [aria-current="page"]').get_attribute("data-tab") == name
                assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1")
            if width <= 760:
                boxes = [button.bounding_box() for button in page.locator("nav button").all()]
                assert len({round(box["y"]) for box in boxes}) == 1
                assert min(box["height"] for box in boxes) >= 44

        def filters():
            tab("lancamentos")
            assert page.locator("#entry-search [name=text]").is_visible()
            assert not page.locator("#entry-search [name=amount]").is_visible()
            page.locator("#entry-advanced-toggle").focus()
            page.keyboard.press("Enter")
            page.locator("#entry-search [name=amount]").fill("123.45")
            page.locator("#entry-search .primary").click()
            assert "1 ativo" in page.locator("#entry-advanced-toggle").inner_text()
            tab("resumo")
            tab("lancamentos")
            assert page.locator("#entry-search [name=amount]").input_value() == "123.45"
            page.locator("#clear-entry-search").click()
            assert page.locator("#entry-search [name=amount]").input_value() == ""

        def investments():
            tab("investimentos")
            assert not page.locator("#portfolio-account").is_visible()
            open_group(page, "#portfolio-account-tools")
            page.locator("#portfolio-account [name=name]").fill("Reserva QA")
            page.locator("#portfolio-account .primary").click()
            open_group(page, "#portfolio-event-tools")
            assert not page.locator("#portfolio-account").is_visible()
            assert page.locator("#portfolio-event").is_visible()
            page.locator("#portfolio-event [name=amount]").fill("125")
            page.locator("#portfolio-event .primary").click()
            page.get_by_text("Movimento salvo", exact=False).first.wait_for()
            assert page.locator("[data-patrimony=position]").inner_text().endswith("125,00")
            page.locator("[data-position-edit]").click()
            assert page.locator("#portfolio-account [name=name]").input_value() == "Reserva QA"
            assert not page.locator("#portfolio-event").is_visible()
            page.locator("[data-invest-edit]").click()
            assert page.locator("#portfolio-event [name=amount]").input_value() == "125"
            assert not page.locator("#portfolio-account").is_visible()

        def settings():
            tab("ajustes")
            assert page.locator(".settings-group").count() == 4
            assert not page.locator(".settings-group[open]").count()
            open_group(page, "#settings-data")
            assert page.locator("#import").is_visible()
            open_group(page, "#settings-appearance")
            page.locator("#theme-picker").select_option("dark")
            page.locator('html[data-scheme="dark"]').wait_for(state="attached")
            assert page.locator("#theme-picker").is_visible()
            assert page.locator("#export").is_visible()
            open_group(page, "#settings-system")
            page.locator("#open-diagnostics").click()
            page.locator("#settings-back").click()
            assert page.locator("#theme-picker").is_visible()

        def dashboard():
            tab("resumo")
            assert page.locator(".balance-grid .highlight").is_visible()
            assert page.locator(".flow-income,.flow-expense,.flow-transfer").count() == 4
            assert page.locator(".cash-plot").is_visible()

        def calendar():
            tab("agenda")
            today = page.locator(".calendar-grid .day.today")
            today.click()
            assert page.locator("#day-detail").is_visible()
            page.keyboard.press("Escape")
            assert today.evaluate("day => day === document.activeElement")
            day = page.locator(".calendar-grid .day").nth(12)
            day.click()
            page.locator("#add-day").click()
            entry = page.locator("#entry-form")
            entry.locator("[name=title]").fill("Conta prevista QA")
            entry.locator("[name=amount]").fill("20")
            entry.locator("[name=type]").select_option("saida")
            entry.locator("[name=status]").select_option("previsto")
            entry.locator("button.primary").click()
            page.locator("#editor").wait_for(state="hidden")
            assert "somente previstos" in day.get_attribute("aria-label")
            assert "planned-only" in day.get_attribute("class")
            page.keyboard.press("Escape")

        check("Menu compacto e acesso aos sete módulos", navigation)
        check("Aviso de atenção ausente nos cabeçalhos dos módulos",
              lambda: [tab(name) or page.locator("#show-alerts").wait_for(state="detached")
                       for name in modules])
        check("Filtros recolhíveis, aplicação, persistência e limpeza", filters)
        check("Investimentos: um formulário por vez e edição", investments)
        check("Ajustes: quatro grupos, restauração de estado e diagnóstico", settings)
        check("Resumo: cartão principal e indicadores", dashboard)
        check("Agenda: dia atual, detalhe e recuperação do foco", calendar)
        context.close()
    browser.close()

report = {"buildSha256": hashlib.sha256(build.read_bytes()).hexdigest(),
          "checks": results, "pageErrors": errors, "scope": "DOM com armazenamento em memória" if mock else "HTML em origem de arquivo"}
output.write_text(json.dumps(report, ensure_ascii=False, indent=2))
raise SystemExit(any(row["status"] != "ok" for row in results) or bool(errors))
