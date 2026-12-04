# Contas em Dia — RC32 candidata de recuperação

**NO-GO.** A RC31 permanece a base consolidada; a RC32 é uma candidata técnica para testar a recuperação, não uma liberação. Nenhum dos onze requisitos gerais de produção foi encerrado. Não houve publicação ou operação remota.

## Identidade da base

- ZIP fontes RC31: `42da27ff84b21391c46a4943cb6fb03b4be3150aadb2816ebd2a098b92724a3a`; ZIP PWA RC31: `96e4a545092fc7a360f9f6d0b1c58f33386b8e2c538229f440cf0f7bd54beb9b`. Ambos conferem com o manifesto recebido.
- HTML RC31 reconstruído: `5dbaf2b2b51f1393d76699e7fddcac7a23f87fc77439e2b88bd5bc76092a05ec`. Todos os cinco arquivos PWA reconstruídos conferem com o ZIP oficial.
- HTML RC32: `5f903ff720f67abb4ca2f5e78fbf8527b381596313c4f6bb62a7ec602d976e38`. Duas reconstruções independentes coincidiram.

## Correções reproduzidas

| Cenário | RC31 | RC32 |
|---|---|---|
| Histórico isolado após perda da base principal | Falha | Passou |
| Histórico surge depois da leitura de uma base vazia | Falha | Passou |
| Duas cópias corrompidas distintas após restauração | Falha | Passou |
| Quota impede duplicar a cópia, mas original ainda existe | Falha | Passou |
| Restauração explícita de histórico isolado | Passou | Passou |

A gravação comum é bloqueada quando a base principal está ausente e existe histórico ou quarentena. A primeira cópia distinta permanece em quarentena, e o conteúdo anterior fica no histórico. Se a cópia em quarentena não puder ser gravada, o usuário pode baixar diretamente o original preservado. Ajustes → Outras opções de backup permite baixar a primeira cópia preservada após a restauração. O histórico anterior inválido permanece bruto; o download comum de versões anteriores exige uma base válida, e a recuperação assistida dessa cópia ainda é necessária. Não se trata de um backup criptografado. A tela informa que a cópia original não tem senha.

## Testes executados nesta rodada

- Executor original: 30 etapas com código zero, inclusive sondagem de ambiente (a sondagem registra bloqueio, não aprovação nativa).
- Núcleo independente: 24/24; verificações internas: 342 OK e 4 informativas; 10.000/10.000 caixa e 10.000/10.000 carteira.
- Regressões novas: 1/5 RC31, 5/5 RC32; interface específica 3/3, com downloads reais e armazenamento injetado no Chromium, sem erro JS.
- Interface geral 62/62, reflow 49/49, contraste 100/100, migração sintética 18/18, exportações PDF/CSV 20/20, contrato SW 8/8.
- Manifesto refeito após a inclusão da suíte de interface adicional. Gate final: 38/38 testes; sem erro de integridade, onze bloqueios originais. Os novos testes são exigidos pelo requisito local `rc30-domain`, sem inflar a contagem de requisitos.
- Testes de quota e interface local com armazenamento simulado não equivalem a homologação nativa.

## Quota IndexedDB

A suíte RC31 escrevia a revisão 999 e um registro de quota no próprio banco utilizado nos demais testes. Se o navegador permitisse o commit inesperado, a base sintética ficava contaminada. A suíte revisada cria um banco descartável específico, semeia registros, aplica quota CDP, consulta a quota/uso reportados, usa um Uint8Array e exige `QuotaExceededError` e preservação dos dois registros. Confere também que o banco principal não mudou e remove o banco de teste em `finally`. A falha continua sendo tratada como falha; não há substituição por aborto artificial. O navegador disponível bloqueou arquivo local e loopback com `ERR_BLOCKED_BY_ADMINISTRATOR`; o novo caso nativo não foi executado até o fim. Logs incluídos. A prova nativa precisa ser repetida em ambiente permitido, sem alterar políticas para contornar bloqueios.

## Matriz original (nenhum requisito retirado)

| Requisito | Estado |
|---|---|
| indexeddb-native | Pendente: quota e jornada nativa da candidata |
| full-finance-portfolio | Parcial: regressões de caixa/carteira aprovadas; integração concorrente integral pendente |
| full-a11y-security | Parcial: foco, contraste e UI testados; revisão integral pendente |
| migration-real | Pendente: fixtures antigas reais/sanitizadas |
| source-reconciliation | Pendente: reconciliação Git remoto e modularização ES integral |
| full-visual | Pendente: revisão comercial completa; não redesenhado nesta rodada |
| remote-ci | Pendente: nenhum push ou CI remoto nesta rodada |
| https-offline-update | Pendente: preview HTTPS real e atualização/rollback |
| file-picker | Pendente: seletor nativo com consentimento |
| windows-pwa | Pendente: instalação física |
| android-pwa | Pendente: instalação física |

## Reprodução

A partir de `fontes/`:

```sh
python -m pip install -r requirements-qa.txt
python -m playwright install chromium
python tests/run_checks.py dist-nova
python gate.py dist-nova
python tests/native_browser.py ../base-rc31 dist-nova
```

A última etapa requer ambiente de navegador que permita loopback e arquivo local. A base RC31 exata está incluída em `base-rc31/`. Gate deve retornar 1 enquanto existirem bloqueios. O executor desta entrega registrou 30 etapas; a interface específica e o gate ampliado foram executados separadamente na mesma build. Os próximos executores incluem a interface específica. O HTML e PWA são independentes do bundle anterior; não foi gerado commit ou enviado código ao GitHub.
