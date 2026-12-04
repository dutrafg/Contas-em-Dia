# Contas em Dia — branch de homologação, NO-GO

Base RC40; mudanças RC41 e F02/F03 ainda incompletas. A main é histórica e tem outra arquitetura. `python3 tests/run_checks.py dist-ci` executa as suítes; `python3 gate.py dist-ci` deve falhar enquanto os requisitos obrigatórios não forem comprovados. O diretório `public/` é a build candidata e corresponde ao HTML de `qa-round2-verified`. Não usar dados pessoais; não promover. O projeto Vercel principal mantém o domínio de produção intacto.
