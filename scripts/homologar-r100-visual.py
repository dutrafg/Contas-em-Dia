"""Captura inspeção real da candidata isolada, sem dados pessoais."""
import os, sys
from pathlib import Path
from datetime import datetime
from playwright.sync_api import sync_playwright, expect

html = Path(sys.argv[1]).resolve().as_uri()
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.environ["PLAYWRIGHT_CHROMIUM_EXECUTABLE"], args=["--no-sandbox"])
    for name, width, height in [("mobile",390,844),("desktop",1366,900)]:
        context = browser.new_context(offline=True, viewport={"width":width,"height":height})
        page = context.new_page()
        page.clock.set_fixed_time(datetime(2027,1,26,15))
        page.goto(html)
        expect(page.get_by_text("Saldo livre para gastar",exact=True)).to_be_visible()
        page.screenshot(path=f"evidence/r100-{name}-inicio.png")
        page.get_by_role("button",name="Investimentos",exact=True).click()
        expect(page.get_by_role("heading",name="Investimentos",exact=True,level=1)).to_be_visible()
        page.screenshot(path=f"evidence/r100-{name}-investimentos.png")
        context.close()
    browser.close()
