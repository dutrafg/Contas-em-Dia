# Contas em Dia 1.6.8 — correções e rebranding

## Resultado

A revisão do relatório anexado foi aplicada aos módulos-fonte. O HTML independente, o pacote PWA e o código-fonte foram atualizados para a versão 1.6.8.

## Correções realizadas

| Item | Resultado |
|---|---|
| B1 — dados locais inválidos | O JSON original é guardado em quarentena, novas gravações ficam bloqueadas e a tela oferece baixar a cópia ou importar um backup válido. O diagnóstico informa o estado sem exportar o conteúdo. |
| B2 — validação e injeção por backup | Lançamentos, categorias, limites, parcelas e recorrências são validados antes de restaurar. Tipos são restritos a uma lista permitida; IDs repetidos são rejeitados. |
| B3 — exclusão de ocorrência recorrente | A ocorrência excluída é gravada na lista de exceções da série e não reaparece ao materializar previsões. |
| B4 — campos de agenda em aportes | Um módulo de regras oculta, desativa e limpa repetição e parcelas quando o tipo é Aporte. A regra também tem teste e cenário de diagnóstico. |
| B5 — data do novo lançamento | Criar lançamento fora da Agenda começa em hoje. Lançamentos de datas futuras começam como previstos; lançamentos de hoje ou datas anteriores começam como realizados. |
| B6 — avisos | A tela calcula pendências atuais separadamente dos avisos já emitidos. Datas aparecem em formato brasileiro, contas vencidas têm estado próprio e o aviso do sistema junta as mensagens pertinentes. |
| B7 — logs de erro | Mensagens técnicas são reduzidas a descrições genéricas; valores, títulos e mensagens livres não vão para os logs. A falha de gravação do próprio log também não imprime detalhes sensíveis no console. |
| B8 — cálculos monetários | Saldos, despesas por categoria e limites são somados e comparados em centavos inteiros. |
| B9 — atualização das telas | A região de aviso fica fora da área reconstruída; rolagem, filtro e foco por ID são preservados após renderizações. |
| B10 — PWA | Manifesto, cache e registro do Service Worker usam caminhos relativos. O cache novo é instalado antes da troca; o anterior é removido apenas na ativação. Há fallback de notificação do sistema quando o Service Worker não pode exibi-la. |
| B11 — recorrência | Pausar e encerrar pedem confirmação. Séries encerradas são preservadas e exibidas como encerradas; previsões editadas e itens realizados não são apagados. Backups antigos recebem padrões para os novos campos. |
| B12 — grade do resumo | Dois cartões principais ficam separados dos três totais mensais; não há cartão órfão na grade. |
| B13 — conexão | Indicadores Online e Offline têm estilos próprios e cores distintas. |
| B14 — avisos em Ajustes | Os checkboxes viraram interruptores compactos, mantendo teclado e foco visível. |
| B15 — filtro | O seletor de lançamentos tem largura limitada no desktop e se ajusta ao celular. O filtro permanece após renderizar novamente. |
| B16 — altura móvel | O layout usa unidades `dvh`; o menu desktop não mantém altura fixa que deixe uma área vazia ao rolar. |
| B17 — capitalização | Removida a transformação CSS que alterava nomes e textos técnicos. |
| B18 — área segura | O HTML inclui `viewport-fit=cover` e o aviso usa as margens seguras do dispositivo. |

Também foram corrigidos: categoria com tamanho inconsistente, reimportação do mesmo arquivo após cancelar, atualização `updatedAt` após falha, pluralização e descrição acessível dos dias, renovação da permissão do arquivo vinculado e cores de limite alinhadas aos marcos de 75% e 100%.

## Rebranding aplicado

- Símbolo SVG de confirmação, sem glifo dependente de fonte.
- Assinatura “Tudo em dia, tudo à vista.”
- Temas Automático, Claro e Escuro em Ajustes, preservados no backup local.
- Paleta clara com fundo areia e a paleta escura revisada para tons verdes.
- Resumo com saldos em destaque e totais mensais separados.
- Controles de aviso e filtro ajustados para telas estreitas.
- Fontes de interface abaixo de 12 px eliminadas.

## Diagnóstico e testes

O relatório JSON acompanha as funções de proteção de dados locais, formulário de aportes, recorrências, parcelas, alertas, autorização do backup, armazenamento e layout. Os cenários são executados em dados sintéticos e não alteram as contas reais.

- `npm test`: **44 testes aprovados, 0 falhas**.
- `npm run build`: **build de produção concluído**.
- `npm run html`: **HTML independente gerado**.
- Testes estruturais verificam conteúdo das telas, IDs, controles, CSS responsivo, caminhos do PWA e estados de armazenamento.

Não foi feita validação visual em aparelhos físicos, instalação offline real, nem auditoria com leitor de tela. Os testes automatizados não substituem essas conferências.

## Pendências de produto

- Editar a série inteira como uma ação; hoje a edição afeta somente a ocorrência selecionada.
- Busca e agrupamento mensal do histórico; paginação para volumes muito grandes.
- Mini-gráfico de projeção, ação rápida “Marcar como pago” e desfazer exclusão.
- Navegação inferior móvel e conjunto completo de ícones SVG.
- Resumo ao vivo do total de uma compra parcelada.
- Fonte Inter embarcada localmente e ícones PNG adicionais para validação em lojas/instaladores.
- Substituir `confirm()` e diálogos nativos por diálogos próprios temáticos.

Alertas do sistema dependem de permissão e suporte do navegador. O aplicativo não oferece alertas agendados quando está fechado, pois não há serviço push nem agendador instalado.
