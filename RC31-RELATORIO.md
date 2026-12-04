# Contas em Dia 1.7.0 RC31

**NO-GO para produção.** Base desta rodada: RC30 validada, HTML SHA-256 `5ed82693065a50f8f76e42de43fb91b3b09e2e0114a864b5ee64c82c362a7c3b`. Os onze critérios de produção continuam abertos no gate. Os testes parciais verificam os comportamentos descritos a seguir.

| Frente | Implementação e resultados | Limite de homologação |
|---|---|---|
| Armazenamento | Tela de recuperação com cópia das quatro tabelas em uma transação IndexedDB somente leitura. Chromium confirmou download com metadados ausentes e inválidos, recarga, revisão concorrente, aborto de duas tabelas e restauração da quarentena local. Quota nativa do HTML `file://` gerou `QuotaExceededError` e preservou a base anterior. | A configuração CDP de quota IndexedDB permitiu o commit que deveria falhar. O teste segue vermelho. A cópia bruta é destinada à recuperação assistida e não é um backup padrão importável. A reinserção do índice nos testes aconteceu apenas em base sintética para verificar a reabertura. |
| Conciliação | Resumo e relatórios usam o mesmo subtotal de movimentos previstos. A Agenda usa as mesmas categorias de movimento e exibe o detalhe também ao lado do mês. O E2E conferiu caixa, previsão, carteira, lançamento, agenda, orçamento, relatório e CSV com aportes, resgates e transferências, recusou gravação da carteira em aba desatualizada e repetiu com os valores multiplicados por um milhão. | Foram exercitados casos representativos de integração e a regressão de 10 mil cenários por grupo. Isso não certifica combinações exaustivas entre concorrência, restauração, migração e carteira. |
| Segurança e acessibilidade | CSP preservada e aplicada em Chromium. O jsPDF 4.2.1 incorporado é idêntico ao binário do pacote npm. O resultado da auditoria npm, feito para a mesma dependência na RC30, foi reaproveitado com essa comparação de bytes. Diálogo de senha rotulado e tela de recuperação com foco inicial, instrução de privacidade e status anunciado. O axe foi executado nas sete telas e em três diálogos nos modos claro e escuro, com zero violações apontadas e itens marcados para avaliação manual. | Leitor de tela, zoom e toque em dispositivos físicos, validação completa das fontes e política HTTP do futuro ambiente de hospedagem. A diretiva CSP `frame-ancestors` cabe ao servidor, pois o elemento meta não a suporta. [MDN](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy/frame-ancestors) |
| Refatoração | Controle principal separado das interfaces de relatórios, carteira e recuperação. Downloads usam uma rotina única para liberar URLs temporárias. Consolidação financeira compartilhada com funções que trabalham em centavos inteiros. | O empacotamento ainda produz um runtime único, e a reconciliação integral com a base remota continua pendente. |
| Visual | Revisão incremental da hierarquia, ações, listas, painel do dia, carteira, orçamento, exportação e ajustes nos sete módulos. Capturas comparáveis em 390 e 1366 px e regressão de reflow em sete larguras. Incluída atenção à preferência por movimento reduzido. | Aprovação comercial integral e validação em dispositivos reais continuam pendentes. |

## Evidências

- Executor local com 29 etapas aprovadas. Inclui 10 mil cenários de caixa, 10 mil de carteira, 49 verificações de reflow, 100 verificações de contraste e exportações com leitura independente.
- Suite nativa separada. Doze casos aprovados e um caso com falha, quota do IndexedDB. A atualização RC30 → RC31 e a reabertura offline foram executadas via loopback HTTP.
- Capturas com uma mesma base sintética em desktop e celular. O relatório do axe contém também os pontos que exigem julgamento humano.
- Sem publicação na main, branch remota ou produção. Instalação física, seletor externo, backups históricos reais e CI remoto continuam sem nova evidência.

## Reprodução

```sh
python -m pip install -r requirements-qa.txt
python -m playwright install chromium
python tests/run_checks.py dist-rc31
python gate.py dist-rc31
python tests/native_browser.py /caminho/build-rc30 dist-rc31
python tests/visual_audit.py /caminho/rc30.html dist-rc31/Contas-em-Dia-v1.7.0-RC31-Homologacao.html capturas --axe /caminho/axe.min.js
```

Os caminhos da RC30 apontam para o HTML e a pasta que contém `pwa/`. Para reproduzir com um Chromium fornecido pelo ambiente, configure `CED_CHROMIUM`. O gate usa código 1 quando algum critério fica pendente. A suíte nativa usa código 1 se algum cenário falha. O ZIP PWA contém os arquivos prontos para servir juntos em uma origem compatível.
