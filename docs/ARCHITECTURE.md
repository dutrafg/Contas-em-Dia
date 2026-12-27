# Arquitetura — Contas em Dia 2.0

## Princípios adotados
- **Local-first e offline-first:** todas as operações financeiras essenciais ocorrem localmente no navegador via IndexedDB (Dexie.js).
- **Separação de responsabilidades:** interface (`components/`, `features/`), domínio e regras puras (`domain/`) e persistência (`data/`) são camadas independentes.
- **Sem excesso de camadas:** diretórios são criados apenas quando passam a conter módulos ativos.
- **Estado compartilhado simples:** React Context + hooks nativos (`src/app/AppContext.tsx` e `src/app/useApp.ts`), sem Redux.

## Estrutura ativa na R01

```text
src/
  app/                 # Componente raiz e contexto global de navegação, competência e tema
  components/
    layout/            # AppShell responsivo (navegação inferior mobile + sidebar desktop)
    ui/                # Componentes base reutilizáveis (Card)
  data/
    database/          # Esquema Dexie (18 tabelas) e seed atômico/idempotente
    repositories/      # Acesso centralizado ao IndexedDB com validação Zod
  domain/
    finance/           # Funções puras monetárias (centavos) e calendário civil brasileiro
    types/             # Contratos TypeScript de todas as entidades financeiras
    validation/        # Esquemas Zod de integridade
  features/
    dashboard/         # Tela inicial R01 com indicadores reais zerados (R$ 0,00)
    configuracoes/     # Preferência de tema persistida, regras de 2027 e privacidade local
    navigation/        # Estado transparente para módulos previstos nas revisões R03–R08
  hooks/               # Controle de atualização da PWA (usePwaUpdate)
  styles/              # Tokens CSS Variables (tokens.css) e base Tailwind (global.css)
  tests/               # Testes unitários e de integração (Vitest)
e2e/                   # Testes ponta a ponta (Playwright)
public/icons/          # Ícones SVG próprios (192, 512 e maskable)
```

## Decisões técnicas relevantes
- **Compatibilidade Node 18+:** `@playwright/test` fixado em `1.49.1` e override de `workbox-build` em `7.1.0` para compatibilidade estável tanto em Node 18 quanto em Node 20/22.
- **PWA controlada:** `registerType: 'prompt'` impede recarregamento forçado durante lançamentos financeiros.

## R23
As mutações de domínio dos repositórios são centralizadas em `alteracaoAtomica.ts`, que mantém o contador de revisão na mesma transação IndexedDB (escopo de tabelas completo). A restauração utiliza transação própria e compara a revisão capturada na prévia. `useDadosFinanceiros` lê um snapshot em transação de leitura. Repositórios preservam as entidades existentes, sem segundo banco operacional. O módulo de estatísticas continua lazy; a Central utiliza bancos descartáveis separados.
