# Changelog

## 1.7.0 RC15

- Centraliza regras de fluxo e calendário em módulos ES e amplia a verificação de formatação das fontes.
- Verifica manifest, ícones, agenda na virada do ano e isolamento dos caches da raiz e da subpasta.
- Mantém as verificações manuais do seletor e da instalação física separadas da suíte automatizada.

## 1.7.0 RC14

- Adiciona cinco paletas e variantes claro/escuro, mantendo o modo automático e a aparência anterior por padrão.
- Audita telas e navegação em múltiplas larguras no Chromium com axe-core.

## 1.7.0 RC13

- Registra posição inicial, aporte, rendimento creditado, resgate líquido e meta vinculada.
- Concilia transferências em uma única revisão e preserva aportes históricos.
- Distingue resgates de receitas externas nos relatórios.

## 1.7.0 RC12

- Adiciona tetos semanais opcionais, histórico de três meses e restante real, inclusive negativo.
- Reexecuta migração direta da main 1.6.8 em Chromium com parcela e recorrência criadas no aplicativo histórico.
- Identifica no PDF caracteres sem glifo e preserva o texto original no CSV.

## 1.7.0 RC11 — candidata de relatórios

- Cria consultas mensal, anual e personalizada em revisão persistida, com caixa global, previsão, categorias, evolução diária e lançamentos filtrados.
- Adiciona CSV UTF-8 com proteção contra fórmulas e PDF A4 com paginação local.
- Mantém a implementação em uma branch independente enquanto o seletor externo aguarda homologação.

## 1.7.0 RC10

- Distingue quota excedida, transação abortada e armazenamento indisponível, mantendo exportação manual disponível depois de uma falha que não fechou a sessão.
- Aborta a gravação pendente no arquivo anterior se o vínculo mudar antes da confirmação.
- Verifica rejeição nativa de quota, falhas injetadas, estado persistido e exportação após recarregar.
- Separa o sucesso técnico dos testes do gate obrigatório de homologação.

## 1.7.0 RC9

- Centraliza as regras de sinal e validação do motor financeiro. Cada lançamento respeita a faixa do esquema v1 antes de entrar no cálculo e o bruto limita a faixa de subtotais.
- Formata centavos no padrão brasileiro com fração extraída do inteiro.
- Preserva a projeção anterior ao rejeitar uma data fora da faixa do aplicativo.
- Corrige o contraste do título auxiliar e mantém todos os módulos visíveis na navegação móvel, com botões de ao menos 44 px.
- Reconstrói fontes do HTML RC8 e gera HTML único e PWA a partir da mesma fonte.
- Adiciona ícones PNG e cache de prévia versionado por conteúdo e escopo, com confirmação de atualização.
- Acrescenta verificações ao diagnóstico e suíte independente com oráculo BigInt, mutação e Chromium.
