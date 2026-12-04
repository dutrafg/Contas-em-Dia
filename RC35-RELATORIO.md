# Contas em Dia 1.7.0 RC35 — desenvolvimento técnico e visual

**NO-GO para produção.** Base RC34 conferida e reconstruída: SHA-256 `9bf28a028031b6255870786189fd187c944e4258c06d3e90398026b2a72ff3c5`. HTML RC35 `4ddf239605c4817a6fbdd5609f782400510aa775df12438d993f4e9be339ba0f`. Duas compilações reproduziram os mesmos bytes do HTML e dos cinco arquivos PWA.

## Correções técnicas
- Na RC34, a gravação aceitava chaves de histórico iguais à revisão corrente, futuras ou não numéricas. Isso poderia substituir evidência anterior por `history.put` ou permitir que a retenção removesse registros incompatíveis. A RC35 rejeita tais chaves antes da ação transacional, inclusive em leitura, preservando o original para a tela de recuperação. Teste de contrato simulado: 1/4 na base, 4/4 na candidata; inclui gravação válida com histórico anterior.
- O gate vincula a nova evidência ao contrato de armazenamento e exige as quatro verificações visuais. O executor pode gerar manifesto parcial quando faltam evidências, sem aprovar os requisitos ausentes. O gate rejeita a tentativa de usar as suítes visuais alternativas com armazenamento em memória como prova de origem nativa. Três testes direcionados do gate parcial passaram. A suíte completa do gate não foi executada nesta rodada.
- Atualizada a referência da versão e dos artefatos do workflow GitHub; nenhuma execução remota ou publicação foi feita.

## Refinamentos visuais
- Relatórios: retirada da revisão técnica da consulta visível, mantendo aviso de dados desatualizados e recorte de datas.
- Investimentos: cartões superiores com alturas iguais; patrimônio consolidado em largura total e maior destaque no celular; grade de três colunas no desktop. Cabeçalhos mobile com espaçamento mais compacto.
- Quatro verificações direcionadas passaram no DOM real (320, 390 e 1366 px), com armazenamento simulado. Datas de controles nativos permanecem dependentes do navegador; a apresentação brasileira em aparelhos físicos não foi homologada.

## Evidências desta rodada
- Executor: 31/33 etapas com código 0; duas suítes de origem file:// bloquearam (`ERR_BLOCKED_BY_ADMINISTRATOR`). A etapa `native-probe` gera relatório de alcance, não certifica PWA nem IndexedDB. Manifesto parcial e gate executados separadamente.
- 24/24 testes independentes, 342 verificações internas, 10.000/10.000 cenários de caixa e 10.000/10.000 de carteira, 62/62 verificações gerais de interface com armazenamento em memória, 49/49 reflow, 100/100 contraste, 18/18 migração sintética, 20/20 exportações, 8/8 contrato SW.
- 21/21 e 15/15 verificações alternativas das revisões RC33 e RC34 com armazenamento em memória. Evidências `rc33-mock.json`, `rc34-mock.json` distintas das suítes de origem nativa. Os testes bloqueados não foram aprovados.
- Gate parcial: 23/35 requisitos com evidência aprovada, 11 bloqueios originais e `ui-mock` bloqueado adicionalmente porque faltaram as evidências nativas exigidas. Sem erros de integridade. Não significa regressão funcional confirmada, nem encerramento de qualquer dos 11 bloqueios originais.

## Próximas validações
1. Repetir as suítes nativas em origem autorizada, incluindo quota real, conflito, recuperação e instalação física. Preservar os resultados negativos e investigar a quota com perfil descartável.
2. Concluir reconciliação de fontes e modularização, segurança/acessibilidade integral, migração com bases históricas sanitizadas e conciliação financeira em fluxos extremos.
3. Validar o acabamento visual em dispositivos físicos, datas e teclado, HTTPS/offline/rollback, seletor nativo e CI em branch isolada. Não publicar na main sem autorização explícita.

## Reprodução
`python tests/run_checks.py dist-rc35` (diretório vazio); `python gate.py dist-rc35`. O código de saída não-zero é esperado enquanto a homologação não for concluída. As alternativas DOM são opcionais: `python tests/rc33_visual.py <html> <json> --mock-storage` e equivalente RC34. Não renomear as evidências alternativas para substituir as nativas.
