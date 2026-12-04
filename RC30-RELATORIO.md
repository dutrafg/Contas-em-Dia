# Contas em Dia 1.7.0 RC30 | decisão de produção

**NO-GO. Dos 11 bloqueios originais, 0 foram encerrados e 11 permanecem pendentes.** As correções e homologações parciais abaixo foram executadas sobre a RC29 oficial. A RC30 identifica a candidata; a versão estável 1.7.0 continua sujeita à aprovação dos requisitos. Nenhuma publicação em produção ou na main foi feita.

## Base e integridade

- RC29 ZIP `a620a3df90b9a192511027707dfbb5ad6e5d83c3a8e22aff77cdd5ee39e2d49d`.
- RC29 HTML reconstruído `fc5f4d9fa8a1c78e68226843d4216cad75d44ebeadcb1744d650566ffb1da25f`. Os cinco arquivos PWA reconstruídos são idênticos ao pacote RC29.
- Checkpoint original RC30 ZIP `ae9d5381b693f4eb71dc4fb68c9c742196333b8410e9b377eb3fcfb218276396`. Sua evidência parcial foi preservada em `checkpoint/` para rastreabilidade.
- HTML candidato `5ed82693065a50f8f76e42de43fb91b3b09e2e0114a864b5ee64c82c362a7c3b`. Compare o SHA-256 com `gate-manifest.json` e `SHA256SUMS.txt`.
- GitHub consultado em leitura. Main `0f3cc5644a08aea2a5a133c8e7a66bcaf1d60772` e referência RC15 `65809d220b43a05980b80b7826fdb08f88fbe006`. O commit RC29 `9503836` aparece como referência histórica do plano e o bundle correspondente não veio nos ZIPs recebidos. O bundle desta entrega preserva história local desde a referência RC15 usada como pai do commit desta entrega.

## Correções verificadas

- Quarentena. A falta da base principal exige recuperação explícita quando existe cópia de segurança. Leituras inválidas subsequentes preservam a primeira cópia. A restauração salva a cópia no histórico e, quando a gravação falha, a regressão verifica restauração do histórico e preservação da quarentena. A recuperação com sucesso foi reproduzida na interface do HTML local.
- Recorrência. Criação e importação validam tipo, limites do valor e exclusões vinculadas à data original da série. Casos de fim de mês e ano bissexto foram exercitados. Lançamentos patrimoniais avulsos continuam sujeitos às regras já existentes.
- Backup verificado. O limite é aplicado ao UTF-8 antes do checksum. A codificação é reaproveitada na verificação e exportação. AES-GCM e checksum têm propósitos distintos. O checksum comprova integridade do payload, enquanto somente o formato criptografado protege a confidencialidade com senha.
- Service worker. O teste de contrato passou a usar o arquivo `RELEASE_VERSION` como referência independente e passou 8/8. O Chromium confirmou ativação explícita, troca do cache da mesma origem, isolamento do cache de outro escopo, reabertura offline e preservação da revisão.
- Segurança. O build gera CSP com hashes dos três scripts embutidos. Chromium confirmou bloqueio de script inline sem hash na build distribuída. Estilos inline continuam necessários para estilos dinâmicos. `npm audit` do pacote npm jsPDF 4.2.1 e de sua resolução de dependências retornou zero avisos naquele recorte. Esse resultado não comprova equivalência binária do conteúdo vendorizado nem substitui uma auditoria completa. jsPDF é MIT e as fontes Noto Sans identificadas nos TTFs incorporados são OFL 1.1. Consulte `vendor/LICENSE-*.txt`, [avisos oficiais do jsPDF](https://github.com/parallax/jsPDF/security) e [releases](https://github.com/parallax/jsPDF/releases).
- Visual. Ajustes de hierarquia e espaçamento nos sete módulos, filtros de Lançamentos agrupados e saldo em superfície sólida. As capturas comparáveis usam a mesma base sintética a 390 e 1366 px. A revisão preservou as cinco paletas e a estrutura de navegação. Como referência de hierarquia, foi consultada a documentação do [Organizze](https://ajuda.organizze.com.br/hc/pt-br/articles/6106399440147-Web-Limite-de-gastos), sem reprodução da interface. O trabalho visual entregue é incremental.
- Relatórios. Foram executadas as cinco verificações de exportação padrão e as quinze de exportação extrema com leitor independente. Foram inspecionadas as páginas 1, 15 e 29 do PDF extremo. As exportações sintéticas são parte das evidências.

## Matriz original de homologação

| ID | Teste e evidência desta execução | Estado e validação faltante |
|---|---|---|
| indexeddb-native | `native-browser.json`. Gravação, recarga, conflito de revisão, aborto real de duas tabelas e preservação de órfãos | **Pendente.** A quota configurada via CDP não provocou a falha esperada. Completar quota nativa, metadados corrompidos e jornada de recuperação. QA navegador |
| file-picker | Seletor nativo externo fora da sessão headless | **Pendente.** Sessão visível em Windows com arquivo e perfil temporários. QA Windows |
| migration-real | `migration.json`. 18 checks, runtimes históricos RC15–29 com fixtures sintéticas | **Pendente.** Obter backups históricos sanitizados, inclusive 1.6.8, RC8, RC9, RC10, RC15 e RC17, e conciliar importação/idempotência/rollback em origens distintas. QA dados |
| full-finance-portfolio | `core.json`, `scenarios.json`, `portfolio-scenarios.json`, `native-browser.json` e relatórios. 10 mil cenários de caixa e 10 mil de carteira | **Pendente.** Estender concorrência e integração extrema ponta a ponta da carteira, com conciliação por módulo. QA financeiro |
| full-a11y-security | CSP nativa, verificação de backup, 100 medições de contraste, axe WCAG nas telas principais e inventário inicial de dependências | **Pendente.** Leitor de tela, todos os estados e modais, análise de dependências vendorizadas completa, isolamento HTTPS e ameaças remanescentes. QA acessibilidade e segurança |
| source-reconciliation | RC29 e RC30 comparadas. Árvore candidata em diretório isolado sobre a referência GitHub RC15 | **Pendente.** Reconciliação remota integral e refatoração ES dos módulos restantes. Engenharia |
| full-visual | `visual-audit.json`, 28 capturas comparáveis, 49 checks de reflow e regressões dos sete módulos | **Pendente.** Redesign comercial integral, todos os fluxos secundários, zoom real, tamanhos restantes e toque em dispositivo. Design e QA |
| remote-ci | Workflow para branch isolada. O Git por HTTPS não recebeu credencial de escrita. Integração disponível para escrita arquivo a arquivo, sem envio atômico do histórico | **Pendente.** Enviar o commit em branch isolada com credencial autorizada, rodar GitHub Actions e guardar SHA, logs e artefatos. Engenharia |
| https-offline-update | SW real, atualização RC29 → RC30 e reabertura offline em loopback HTTP, com cache de outro escopo preservado | **Pendente.** Repetir em preview HTTPS confiável, incluindo falhas e rollback. QA PWA |
| windows-pwa | Chromium Linux headless e testes técnicos locais | **Pendente.** Instalação e ciclo de vida físicos no Windows 11. QA Windows |
| android-pwa | Capturas mobile e reflow CSS | **Pendente.** Instalação, toque, teclado e ciclo de vida em Android físico. QA Android |

## Reprodução

1. Instale Node.js, Python, `python -m pip install -r requirements-qa.txt` e `python -m playwright install chromium`. Se necessário, informe o binário Chromium com `CED_CHROMIUM`. Foi usado Chromium Headless 138.0.7204.0 via pacote npm @sparticuz/chromium, Playwright 1.62.0, Python 3.12.16 e Node 24.22.3. O lançador Chromium original apontava para um binário ausente, e a CDN do Playwright respondeu 403.
2. Execute `python tests/run_checks.py dist-local`. A saída precisa começar vazia. Rode `python gate.py dist-local`. O código 1 do gate é esperado para esta candidata enquanto houver critérios bloqueados.
3. Com as duas builds PWA em disco, rode `python tests/native_browser.py caminho/rc29 caminho/rc30`. O teste registra falhas reais mesmo quando as demais verificações funcionam.
4. Para capturas, rode `python tests/visual_audit.py caminho/rc29.html caminho/rc30.html capturas --axe caminho/axe.min.js`. O axe-core utilizado foi 4.11.1. O teste não controla leitor de tela, zoom real ou toque físico.
5. Para conferir o bundle, execute `git bundle verify Contas-em-Dia-1.7.0-historico.bundle` a partir de um checkout com a história RC15, ou clone o bundle se completo conforme a saída de verificação.

## Sessão externa de homologação

- Disponibilize RC29 e a candidata em preview HTTPS isolado e registre os hashes do HTML, manifesto e SW. Use perfis descartáveis e apenas dados sintéticos.
- No Windows 11 (Chrome e Edge), instale a RC29. Cadastre um lançamento e exporte um backup. Vincule um arquivo temporário, cancele uma tentativa, autorize, grave duas vezes e releia. Feche e reabra, revogue, tente escrever e reautorize. Troque, renomeie ou bloqueie o arquivo e confirme a sinalização e a recuperação. Teste backup manual e restauração.
- No Android físico, confirme instalação em janela standalone, versão visível, toque, teclado e leitura do calendário. Nas duas plataformas, atualize em HTTPS, feche completamente, reabra offline, confira a revisão e o saldo, teste nova alteração, volte online e registre falha/rollback controlado com backup disponível.
- Anexe versão do navegador e SO, evidência visual da origem e da versão, revisão e contagem antes/depois, resultado por passo, eventos do SW, SHA-256 dos arquivos e diagnóstico em Ajustes → Verificar aplicativo. Para dados históricos, exporte somente bases de teste dos aplicativos originais e registre a versão exata que gerou cada arquivo.
