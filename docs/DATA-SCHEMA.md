# Esquema de Dados — IndexedDB (Dexie.js)

- **Banco padrão:** `ContasEmDia2027DB`
- **Versão do esquema:** `2` (`VERSAO_ESQUEMA_ATUAL = 2`)
- **Isolamento para testes/diagnóstico:** `criarBancoIsolado(sufixo)` cria bancos separados sem tocar nos dados reais.

## Tabelas e índices (v1)

| Tabela | Chave | Índices |
| --- | --- | --- |
| `receitas` | `id` | `competencia`, `origem`, `situacao`, `dataPrevista`, `alunoId`, `recorrenciaId` |
| `alunos` | `id` | `nome`, `ativo` |
| `despesas` | `id` | `competencia`, `data`, `categoriaId`, `formaPagamento`, `cartaoId`, `situacao`, `tipo`, `recorrenciaId` |
| `categorias` | `id` | `nome`, `ordem`, `arquivada` |
| `cartoes` | `id` | `nome`, `arquivado` |
| `comprasCartao` | `id` | `cartaoId`, `dataCompra`, `categoriaId`, `estornada` |
| `parcelasCartao` | `id` | `compraCartaoId`, `cartaoId`, `faturaId`, `competencia` |
| `faturas` | `id` | `[cartaoId+competencia]`, `cartaoId`, `competencia`, `situacao` |
| `pagamentosFatura` | `id` | `faturaId`, `cartaoId`, `dataPagamento` |
| `orcamentos` | `id` | `[competencia+escopo]`, `competencia`, `escopo`, `referenciaId` |
| `reservas` | `id` | `receitaId`, `competencia`, `origem`, `situacao` |
| `aportes` | `id` | `investimentoId`, `reservaId`, `competencia`, `data` |
| `investimentos` | `id` | `instituicao`, `ativo` |
| `resgates` | `id` | `investimentoId`, `competencia`, `data` |
| `emergencias` | `id` | `competencia`, `dataRetirada`, `origemReserva`, `categoriaId` |
| `recorrencias` | `id` | `tipoRegistro`, `ativa` |
| `configuracoes` | `id` | Registro único `'principal'` |
| `metadados` | `chave` | Versão do app, revisão e esquema |

## Seed inicial idempotente (`src/data/database/seed.ts`)
- Executado em transação atômica `rw`.
- Insere 10 categorias iniciais (Moradia, Contas básicas, Mercado, Saúde, Comunicação, Compras, Educação, Profissional, Lazer, Outros) somente se `categorias.count() === 0`.
- Insere configuração padrão (`2027-01-01`, 10% salário, 30% personal, Banco Inter 100% CDI, tema `auto`) somente se ausente.
- Solicita `navigator.storage.persist()` quando suportado pelo navegador.

## v2 e R23
Orçamentos possuem chave lógica única `&chaveUnica` com competência, escopo e referência. Revisão `revisao_banco` em metadados avança atomicamente nas escritas de domínio. Campos opcionais das recorrências: `inicioCompetencia`, `fimCompetencia`, `competenciasGeradas` (evita recriação de ocorrências excluídas). A série CDI fica em configurações; merge por data. Backup v2 tem verificação FNV-1a de corrupção, não assinatura criptográfica; Zod e invariantes relacionais antes da restauração. Não apagar banco para migrar. Algumas incompatibilidades legadas são rejeitadas explicitamente para preservar dados atuais.
