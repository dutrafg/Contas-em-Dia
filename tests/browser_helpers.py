"""Mantém os testes instrumentados compatíveis com a CSP da distribuição."""
import base64
import hashlib
import re
from time import monotonic, sleep


def instrumented_html(html):
    """Atualiza os hashes apenas da cópia instrumentada usada pelos testes."""
    scripts = re.findall(r"<script>(.*?)</script>", html, flags=re.DOTALL)
    hashes = " ".join(
        "'sha256-" + base64.b64encode(hashlib.sha256(script.encode()).digest()).decode() + "'"
        for script in scripts
    )
    return re.sub(r"script-src (?:'sha256-[A-Za-z0-9+/=]+' ?)+;",
                  f"script-src {hashes};", html, count=1)


def wait_for(page, predicate, *, arg=None, timeout=6000):
    """Consulta o predicado por CDP sem usar eval dentro da página."""
    deadline = monotonic() + timeout / 1000
    while monotonic() < deadline:
        if page.evaluate(predicate, arg):
            return
        sleep(0.03)
    raise AssertionError(f"Condição não observada em {timeout} ms: {predicate}")


def open_group(page, selector):
    """Abre o painel como o usuário faria antes de interagir com o conteúdo."""
    group = page.locator(selector)
    group.wait_for(state="attached")
    if group.get_attribute("open") is None:
        group.locator(":scope > summary").click()


def load_visual_mock(page, build):
    """Cópia DOM com armazenamento sintético. Nunca é teste de origem nativa."""
    html = build.read_text().replace(
        'if (!supportsPwaOrigin() && location.protocol === "file:") {', 'if (true) {', 1
    ).replace('<div id="app"></div>',
        '<div id="app"></div><script>Object.defineProperty(window,"localStorage",{value:(()=>{const m=new Map();return {getItem:k=>m.has(k)?m.get(k):null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k)}})()});</script>',1)
    page.set_content(instrumented_html(html))
