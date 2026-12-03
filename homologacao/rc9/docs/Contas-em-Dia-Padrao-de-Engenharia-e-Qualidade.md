# Contas em Dia — Padrão de engenharia e qualidade

Base de auditoria: 1.7.0 RC8. Estado: homologação pendente. Este documento define critérios de aceite, não certifica conformidade ou ausência de bugs.

## 1. Regra de avanço

Para cada alteração: especificar comportamento e invariantes; reproduzir defeitos; implementar em escopo isolado; executar testes unitários, integração e regressão; testar interface e acessibilidade quando afetadas; corrigir; repetir; registrar resultados e limitações; aprovar somente quando os critérios obrigatórios forem satisfeitos. Não publicar na main sem autorização. Não substituir dados reais por dados sintéticos; usar bases isoladas. Manter versão visível, changelog, backup e caminho de reversão.

## 2. Integridade financeira

Usar centavos inteiros com validação de faixa segura, regras explícitas de arredondamento e fonte de verdade compartilhada. Separar realizado, previsto, investimento e transferência. Conferir saldos iniciais, filtros de data, recorrências, cancelamentos, edições, exclusões, viradas de mês/ano, anos bissextos, valores inválidos, duplicidades, importação e recuperação de backup. Testar relatórios e exportações contra um oráculo independente e conciliar centavo a centavo para o mesmo período e semântica. Um erro financeiro de R$ 0,01 impede aprovação. Não apresentar valores inválidos como zero.

## 3. Design system

Proposta de temas: Esmeralda, Midnight, Ocean, Minimal e Slate, inicialmente conceituais. Preservar as preferências existentes e validar cada paleta antes da inclusão. Tokens semânticos para superfícies, texto, bordas, foco, entrada, saída, investimento, avisos e estados interativos. Tipografia consistente com numerais tabulares; ícones SVG acessíveis; espaçamentos, raios, sombras e gradientes discretos; suporte à redução de movimento. Não depender apenas de cor para indicar estado. WCAG 2.2 AA: contraste de texto normal >=4,5:1, texto grande >=3:1, contraste não textual aplicável >=3:1. Alvos de toque de 44x44 CSS px como meta do produto, respeitando exceções e requisitos aplicáveis. Testar telas de 320, 360, 390, 768, 1024, 1440 px, orientação e zoom. Verificar teclado, leitor de tela, estados vazios, erro, carregamento, offline e conteúdo longo. Fontes e ícones devem permanecer disponíveis offline.

## 4. Arquitetura e manutenção

Separar fonte em core, domain, services, repositories, modules, components, styles e utils. Manter testes unitários, integração, e2e, visual e regressão; scripts de build; documentação; CI; manifest e service worker. HTML único em dist para homologação, não como fonte principal. Migrar incrementalmente preservando contratos e compatibilidade de dados. Código legível, funções coesas, dependências explícitas, comentários em PT-BR sobre decisões e regras não triviais. ESLint, Prettier e JSDoc; considerar tipagem gradual onde trouxer benefício. Não adotar framework novo sem justificativa. Tratar exceções sem esconder falhas, não registrar valores pessoais nem segredos. Backups e migrações testados; dependências auditadas, entradas validadas e HTML dinâmico protegido contra injeção.

## 5. Critérios de aceite e evidência

- Nenhum defeito crítico/alto conhecido aberto na área alterada; nenhuma divergência financeira; nenhum teste obrigatório com falha ou bloqueado.
- Testes de casos típicos e extremos, integração e regressão; testes independentes das próprias rotinas quando possível. Medir cobertura de regras e fluxos, não apenas contagem de cenários. Meta inicial de 90% de cobertura de branches do núcleo financeiro, sem substituir testes de invariantes.
- Validar persistência real, recarregamento, offline, migração e restauração; exportação deve ser comparada ao resultado esperado. Validar visualmente temas, teclado, contraste, layouts e fluxos em navegador/dispositivos.
- Registrar versão, hash, ambiente, caso, esperado, observado, status, reprodução, correção e pendências. Distinguir aprovado, falhou, bloqueado, não executado e informativo. Não contar informativos como aprovação.
- Definir orçamento de desempenho após medir baseline real; testar com volume de dados representativo, dispositivos modestos e sem rede.

## 6. Auditoria estática inicial realizada na RC8

- HTML observado: 4.695 linhas, 1 bloco CSS (1.237 linhas) e 1 bloco JS (3.457 linhas, 143 declarações `function` por expressão regular). O JS compilado contém marcadores de módulos `src/...`; a modularização do repositório fonte não foi verificada. A presença de um bundle não é defeito por si só.
- `node --check` do JS extraído: passou. HTML estático: nenhum ID duplicado ou handler inline detectado; não equivale a validar o DOM renderizado. Foram identificados quatro usos de `innerHTML` e 19 ocorrências de `localStorage` no JS, a revisar quanto à segurança e persistência; não são vulnerabilidades comprovadas.
- CSS: regras do tema claro explícito e automático duplicadas. Consolidar por tokens sem alterar semântica visual.
- Contraste calculado pela fórmula WCAG: `.eyebrow` em #4bd5aa sobre fundo claro #f5f4ef = 1,67:1 (insuficiente para texto de 12 px). Sobre branco = 1,84:1. Sobre fundo escuro #0e1a17 = 9,67:1. Proposta: cor semântica vinculada a `--accent` no tema claro/escuro, retestar. O contraste branco sobre #087b5a é 5,26:1. Verificar no DOM renderizado e em todos os estados. Nenhuma alteração na RC8 nesta auditoria.
- Navegação Chromium local: bloqueada com ERR_BLOCKED_BY_ADMINISTRATOR. Não foi possível homologar visualmente, verificar persistência real ou fluxos e2e. Etapa financeira permanece bloqueada até validação obrigatória.
- Evidência anterior RC8 (arquivo JSON existente): 319 aprovados, 5 informativos, 1.000 cenários e 13.000 verificações sem divergência declaradas, em Node VM e armazenamento simulado. Não foram reexecutadas nesta auditoria; não comprovam integração real.

## 7. Próxima sequência

Concluir integridade dos cálculos e integração real. Revisar fonte modular da mesma versão, não extrair módulos apenas por marcadores do bundle. Aplicar design tokens e correção de contraste em alteração isolada com testes de regressão. Depois seguir os módulos já definidos, com critérios visuais e técnicos em cada etapa. Só incluir temas adicionais após testar a base. Não publicar nem aprovar versão com validações obrigatórias bloqueadas.

## Referências técnicas

- W3C WCAG 2.2: https://www.w3.org/TR/WCAG22/
- W3C contraste: https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum
- MDN módulos: https://developer.mozilla.org/pt-BR/docs/Web/JavaScript/Guide/Modules
- OWASP ASVS: https://owasp.org/projects/asvs/
