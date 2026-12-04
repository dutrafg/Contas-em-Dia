from pathlib import Path
import base64, hashlib, re, sys, shutil
r=Path(__file__).resolve().parent
read=lambda p:(r/p).read_bytes()
# O domínio ES é autônomo. Para o HTML offline, inclui as mesmas declarações
# sem o prefixo export; não há imports, resolução de rede ou transformação de lógica.
domain=read('src/domain/finance.mjs')+b'\n'+read('src/domain/history.mjs')+b'\n'+read('src/domain/objectives.mjs')+b'\n'+read('src/domain/health.mjs')
assert not any(line.lstrip().startswith(b'import ') for line in domain.splitlines()), 'Domínio precisa ser autônomo'
inline=b'\n'.join(line.removeprefix(b'export ') for line in domain.split(b'\n'))
parts=sorted((r/'src/parts').glob('*.js'))
first=parts[0].read_bytes();prefix=b'(() => {\n';assert first.startswith(prefix)
runtime=prefix+inline+b'\n'+first[len(prefix):]+b''.join(p.read_bytes() for p in parts[1:])
assert runtime, 'Fontes ausentes'
(r/'src/runtime.js').write_bytes(runtime)  # artefato gerado, não fonte canônica
# Preserva a ordem da cascata; os blocos CSS são fontes canônicas.
styles=b''.join(p.read_bytes() for p in sorted((r/'src/styles').glob('*.css')))
assert styles, 'Estilos ausentes'
html=read('src/head.html')+b'<style>'+styles+b'</style>'+read('src/shell.html')+b'<script>'+read('src/runtime.js')+b'</script>'+read('vendor/embedded-tail.html')
# Os scripts inline são fixados pelo conteúdo para manter a distribuição offline.
scripts = re.findall(rb"<script>(.*?)</script>", html, re.DOTALL)
if len(scripts) != 3:
    raise ValueError("Revise a política CSP ao alterar os scripts incorporados")
script_hashes = " ".join(
    "'sha256-" + base64.b64encode(hashlib.sha256(script).digest()).decode() + "'"
    for script in scripts
)
policy = (
    "default-src 'none'; base-uri 'none'; object-src 'none'; form-action 'none'; "
    f"script-src {script_hashes}; style-src 'unsafe-inline'; "
    "img-src 'self' data: blob:; font-src data:; manifest-src 'self'; "
    "worker-src 'self'; connect-src 'self'"
)
meta = f'<meta http-equiv="Content-Security-Policy" content="{policy}">'.encode()
html = html.replace(b'<meta charset="UTF-8">', b'<meta charset="UTF-8">' + meta, 1)
out=Path(sys.argv[1]) if len(sys.argv)>1 else r/'dist'
out.mkdir(parents=True,exist_ok=True)
(out/'Contas-em-Dia-v1.7.0-RC41-Homologacao.html').write_bytes(html)
pwa=out/'pwa';pwa.mkdir(exist_ok=True)
for p in (r/'pwa').iterdir(): shutil.copy2(p,pwa/p.name)
(pwa/'index.html').write_bytes(html.replace(b'</head>',b'<link rel="manifest" href="./manifest.webmanifest"><link rel="icon" href="./icon-192.png"></head>',1))
