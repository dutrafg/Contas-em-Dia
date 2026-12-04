## RC29
- Reativação seletiva de avisos de orçamento semanal quando o teto muda ou é removido.
- Validação de tamanho decodificado e Base64 canônico em backups.
- Filtros de relatório acompanham identidade de categoria; restauração limpa consultas e seleção patrimonial anteriores.
- Aviso explícito de consulta referente a revisão anterior.
- Cinco regressões reproduzidas na RC28 e adicionadas ao gate.

# 1.7.0-rc.18
- Corrige filtro de resgates sem migração de schema; distingue transferência de receita.
- Pesquisa de lançamentos por texto normalizado, categoria, situação, tipo, intervalo e centavos.
- Agenda: diálogo por data, totais realizados/previstos e retorno de foco.
- Ajustes reorganizados, backup avançado recolhido, navegação lateral e contraste de switches.
- Mantém cinco paletas e modos claro/escuro/auto; sem alteração do domínio de centavos.

## RC19
- Arquivamento reversível de investimentos e proteção de histórico.
- Gate local de evidências, testes de integridade e regressão.

## RC20
- Transferências internas de carteira sem fluxo de caixa; metas e histórico conciliados.
- Indicadores de saldo diário, despesas e metas no Resumo.
- Correção de rolagem entre módulos, paginação de PDF e teste independente de CSV/PDF.
- Gate fixa base RC19 e valida todos os arquivos PWA e relatórios; 12 bloqueios permanecem.

## RC21
- Corrige três regressões de categorias, limites e edição de aporte.
- Separa fluxos de resgate no resumo; grade compacta, testes de teclado e XSS.
- Separa runtime em 12 partes ordenadas; build reproduzível.
- Adiciona 10 mil cenários patrimoniais BigInt, oito checks de contrato SW e três checks de gate.
- Gate permanece NO-GO com 12 requisitos bloqueados.

## RC22
- Validação de recorrências antes da importação e proteção de contas arquivadas com movimentos futuros.
- Contraste do menu ativo e barras de metas consistentes.
- Testes de backup sintético RC15–RC21, rejeição sem perda na interface e gate ampliado; 12 bloqueios externos/integralidade preservados.

## RC23
- Protege gravação sobre base legada inválida e checkpoint de restauração sob falha; rejeita duplicidade no índice do histórico.
- Corrige foco de navegação, adiciona atalho para conteúdo e melhora acabamento compartilhado.
- Regressões novas 7/7 e 3/3, migração sintética RC15–RC22; gate mantém 12 bloqueios.

## RC24
- Proteção de gravação e consulta no repositório IndexedDB; seis falhas reproduzidas, dez checks de contrato.
- Domínio financeiro ES importável e build offline.
- 15 verificações de relatórios extremos, CSV de 100 mil linhas, PDF de 29 páginas.
- 49 verificações de reflow e legenda acessível no calendário.
- Executor e workflow de homologação candidatos; gate com 17 aprovados locais e 11 bloqueados.

## RC25
- Rejeita oito inconsistências reproduzidas no histórico reversível; 11 testes de regressão e controles positivos.
- Migração sintética estendida à RC24; gate com 18 aprovados locais, 11 bloqueados e 28 testes de integridade.
- Mantém esquema financeiro e interface RC24; build reproduzível.

## RC26
- Protege histórico órfão e cópia de migração contra inicialização ou sobrescrita.
- Migração sintética RC25 acrescentada; gate exige nova suíte com cinco verificações.
- 11 bloqueios obrigatórios preservados.

## RC27
- Percentual real do orçamento em BigInt e excedente explícito.
- Prioridade visual do saldo, aviso sem duplicação e gráfico de saldo zero.
- Regressões de orçamento e DOM, migração sintética até RC26 e gate ampliado.

## RC28
- Separa seleção da Agenda e data do editor; corrige estado vazio da busca e vínculo do filtro de categoria.
- Divide CSS em sete fontes com build idêntico.
- Regressões completas executadas; gate mantém 11 bloqueios.

## RC30 — execução adicional de homologação

- Validado o checkpoint de recuperação, recorrência e backup. Acrescidos casos de rollback, fim de mês e ano bissexto.
- Revisado o contrato independente de versão do service worker e exercitada a atualização real por loopback.
- Aplicada CSP com hashes no HTML único e no PWA. Registradas licenças da biblioteca de PDF e das fontes.
- Refinados espaçamento, foco visual dos módulos e agrupamento dos filtros. Capturas e axe comparativos documentados.
- Gate de produção permanece NO-GO. Consulte RC30-RELATORIO.md.

## RC31

- Exportação somente leitura das tabelas IndexedDB pela tela de recuperação.
- Totais previstos consolidados no domínio e conciliados entre Resumo, Agenda, Carteira, Limites e Relatórios.
- Separação das interfaces de relatórios, carteira e recuperação do controlador principal.
- Revisão visual dos sete módulos, nome acessível no diálogo de senha e tratamento de movimento reduzido.
- Evidências nativas da atualização e do armazenamento. A quota do IndexedDB permanece sem aprovação no teste.


## 1.7.0-rc.32 — candidata de recuperação
- Bloqueia gravação sobre histórico isolado, preserva cópias distintas, oferece download direto sob quota.
- Isola teste nativo de quota e adiciona regressões de domínio e interface.
- NO-GO: onze requisitos originais pendentes.

## RC33

- Navegação mobile em uma linha e avisos concentrados no Resumo.
- Busca de lançamentos com filtros avançados recolhíveis.
- Formulários de investimentos exibidos um por vez e Ajustes agrupados.
- Cartões, calendário e marca revisados. Dias exclusivamente previstos identificados na legenda.

## RC34

- Botões laterais de navegação aparecem quando há módulos além da área visível.
- Relatórios com período e consulta em destaque, datas e filtros recolhíveis.
- Limites com medidor acessível, segmentos para valores realizados e previstos, e situação textual.
- Estados vazios contextualizados e ícones de interface compartilhados.

## RC35
- Proteção de chaves de histórico, manifesto parcial verificável e refinamentos de Relatórios e Investimentos. NO-GO.

## RC36
- Proteção contra lacunas na sequência de revisões persistidas; sufixos contíguos após retenção continuam válidos.
- Operações puras de histórico extraídas para ESM; consulta de orçamento reutiliza o mesmo índice e filtro de valor é convertido uma vez.
- Excedente previsto separado do realizado, fechamento destacado, cadastro de categorias compacto e tabela de lançamentos com rolagem interna.
- Gate mantém os 35 requisitos e exige as novas evidências.

## RC37
- Resumo: compromissos vencidos/próximos, consolidação única e saldos negativos.
- Agenda: Hoje, movimento líquido realizado e previsto, modelos puros.
- Executor: sinalização de erro e testes do gate em manifesto parcial.

## RC38
- Pesquisa e paginação de lançamentos extraídas para o domínio ES.
- Foco preservado na pesquisa e filtros reinicializados após restauração.
- Ícones de seções dos Ajustes, contagem de resultados e campos com altura mínima.

## RC39

- Paginação acessível e intervalo visível; filtros de largura integral; comparação lexical de datas ISO; regressões e microbenchmark. NO-GO.

## RC40
- Otimização da normalização textual e paginação compartilhada com foco e intervalos.
- 4 testes de busca, 6 de paginação e medição repetida. NO-GO.
