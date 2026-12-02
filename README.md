# Contas em Dia v1.6.8

PWA local e offline para lançamentos, investimentos (aportes), agenda e limites mensais de mercado e cartão.

## Rodar

```bash
npm install
npm run dev
```

Abra o endereço exibido pelo Vite. Para testar instalação e offline em produção: `npm run build && npm run preview`. Em hospedagem, use HTTPS e publique o conteúdo de `dist/` com fallback de SPA para `index.html`.

## Publicar na Vercel

O arquivo `vercel.json` configura instalação com `npm ci`, build com `npm run build` e publicação da pasta `dist/`. Importe o repositório `dutrafg/Contas-em-Dia` na Vercel; não são necessárias variáveis de ambiente. A cada atualização enviada à branch de produção, a Vercel cria uma nova implantação. O cache do Service Worker e do manifesto é revalidado para que novas versões do PWA sejam detectadas. Depois da primeira publicação, abra o endereço HTTPS da Vercel e instale o aplicativo por esse endereço.

## Dados e backup

Os dados são gravados no `localStorage` a cada alteração. Em Chrome/Edge de computador, Ajustes permite vincular um arquivo JSON usando File System Access API. A permissão de escrita pode expirar ao fechar o navegador; Ajustes mostra a data da última gravação confirmada e quando é necessário autorizar novamente. Exportação e importação JSON funcionam independentemente desse recurso. Mantenha backups manuais fora do navegador, já que limpar dados do site apaga o armazenamento local.

O saldo disponível soma entradas realizadas e subtrai saídas e aportes realizados. Investimento representa um aporte (transferência de dinheiro do saldo), não o valor de mercado da carteira nem rendimento. Lançamentos previstos aparecem na agenda e não afetam o saldo até serem marcados como realizados. Limites consideram apenas saídas realizadas no mês da categoria correspondente. No formulário, selecione repetição mensal ou parcelas para criar previsões. Edições individuais alteram somente aquele lançamento. Em Lançamentos, recorrências podem ser pausadas, retomadas ou encerradas e parcelas futuras podem ser canceladas sem apagar as realizadas.

Tecnologias: JavaScript, CSS e HTML, Vite para build, Service Worker para cache offline, IndexedDB para guardar o identificador do arquivo autorizado. Sem servidor, cadastro ou sincronização entre dispositivos.

## Diagnóstico

Ajustes contém a opção **Verificar aplicativo**, que exporta verificações e até 500 eventos técnicos recentes, sem descrições ou valores financeiros. O núcleo, os cálculos, categorias, backup, recorrências, parcelas e alertas têm testes executáveis com `npm test`. O build usa `npm run build`.

## Organização

`src/core/store.js` valida e grava os dados; `src/core/logger.js` mantém os eventos e diagnóstico; `src/modules/finance.js` calcula saldo e limites; `src/modules/backup.js` controla o arquivo vinculado; `src/modules/views.js` monta as telas; `src/main.js` coordena a navegação e as ações. Toda nova ação deve registrar um evento com módulo, ação e nível, sem valores ou descrição financeira.

## Diagnóstico ampliado

A área Diagnóstico, dentro de Ajustes, oferece **Verificar novamente** e relatório JSON com auditoria por módulo. Os cenários de cálculo usam dados sintéticos sem modificar seus lançamentos; recursos opcionais (conexão, acesso a arquivo e cache no HTML local) aparecem como informação. O botão de download anima enquanto prepara o JSON. Gere o HTML independente novamente com `npm run html`.

A auditoria percorre as telas geradas (conteúdo, IDs, botões e controles essenciais), testa em dados sintéticos a proteção de dados corrompidos, o formulário, alertas, recorrências, parcelas e a renovação de permissão, verifica dias da agenda, usa o viewport real para detectar transbordamento, consulta cache e atualização do service worker no PWA hospedado e mede armazenamento quando disponível. Os testes estruturais não substituem interação humana nem simulação visual em todas as larguras de tela. A telemetria permanece local e sai do dispositivo somente quando você exporta o JSON.

## Layout para desktop e celular

O CSS está consolidado por componente em `src/style.css`, sem blocos duplicados na camada base. A navegação fica lateral no desktop e horizontal no celular; os temas claro, escuro e automático usam a identidade de marca com símbolo SVG; saldos e projeções aparecem em dois cartões de destaque; os três totais mensais ficam em uma fileira no desktop e se empilham no celular. A agenda cresce em monitores grandes. O diagnóstico mede a faixa e as colunas reais no navegador atual, mas não simula outras resoluções.

## Categorias e limites personalizáveis

Em um lançamento, **Editar categorias** permite criar, renomear e excluir categorias sem perder os campos preenchidos. Na página Limites, é possível criar categorias, definir tetos para qualquer uma delas e renomear categorias já usadas: os lançamentos e o limite acompanham o novo nome. Para preservar o histórico, só é possível excluir uma categoria sem lançamentos. Backups anteriores ganham a lista de categorias ao serem importados.

## Estado do plano de desenvolvimento

Concluído nesta versão: Diagnóstico movido para Ajustes; recorrência mensal com pausa, retomada e encerramento; parcelamento mensal com ajuste em meses curtos e cancelamento de parcelas futuras; avisos de limites 25/50/75/100%, vencimentos e previsão negativa; som opcional desligado por padrão; notificações do sistema somente após autorização; estado persistente da última cópia confirmada; formulário único de limites; categorias sem limite ficam no seletor, sem reaparecer como linhas; saldo disponível hoje e previsão por data; logs sem valores ou descrições; conferência do arquivo após a cópia automática, quando o navegador permite.

Ainda pendente: testes visuais e de instalação offline em dispositivos/navegadores reais; auditoria com leitor de tela; edição da série inteira como uma única ação; mini-gráfico de saldo, busca por lançamentos, paginação para históricos muito extensos, desfazer exclusão, conjuntos completos de ícones SVG e fonte Inter local. As edições atuais alteram somente a ocorrência selecionada. Notificações do sistema dependem de permissão e do suporte do navegador; o PWA fechado não tem agendamento nem push de servidor.

O diagnóstico verifica cenários sintéticos, estrutura das telas, layout na largura atual, armazenamento e disponibilidade dos recursos do navegador. Ele não substitui uma conferência visual em dispositivos reais, e abrir o HTML diretamente no celular não instala nem testa o PWA.
