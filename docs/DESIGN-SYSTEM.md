# Contas Design System — R100 Premium

Inspirado nos princípios de clareza, hierarquia e conteúdo em primeiro lugar (sem copiar elementos proprietários).

## Estratégia de estilização
- **Tailwind CSS** como utilitário principal, conectado a **CSS Variables** em `src/styles/tokens.css`.
- **Tema claro e escuro** controlados pelo atributo `data-theme="light" | "dark"` no `<html>`, reutilizando exatamente os mesmos componentes.
- **Fontes nativas do sistema** sem download externo.
- **Números tabulares** (`.tabular-money` / `font-variant-numeric: tabular-nums`) em todos os valores monetários e percentuais.

## Cores semânticas
- **Destaque da paleta (`--color-accent`):** ações principais e navegação ativa.
- **Verde (`--color-positive`):** receitas e metas cumpridas.
- **Amarelo (`--color-warning`):** atenção (75%–89%).
- **Laranja (`--color-caution`):** proximidade de limite (90%–99%).
- **Vermelho (`--color-danger`):** excesso, erro ou situação crítica (>= 100%).
- **Cinza (`--color-neutral`):** informações neutras.

## Acessibilidade e responsividade
- Áreas de toque mínimas de `44 × 44 px` nos controles interativos.
- Foco visível em `:focus-visible`.
- Respeito a `prefers-reduced-motion: reduce` e `env(safe-area-inset-*)`.
- Navegação inferior (5 destinos) abaixo de `768px` e navegação lateral adaptativa a partir de `768px`, aproveitando toda a largura disponível.

## R22–R23
Dashboard mantém saldo livre primeiro e limites de mercado/cartão imediatamente abaixo. Indicadores secundários compactos em duas colunas no celular. Navegação inferior de cinco destinos, área segura com env(safe-area-inset-bottom), viewport dinâmica, modais com altura limitada pela viewport. Temas claro e escuro do token original, sem camada paralela. Capturas distintas em 390, 768 e 1366 px e matriz de larguras em relatório. Testes de TalkBack, teclado virtual e instalação física continuam manuais.

## R100 Premium

- Cinco paletas: Petróleo (padrão), Oceano, Floresta, Ameixa e Terracota, nos temas claro e escuro.
- A preferência de paleta fica em armazenamento local separado das entidades financeiras, sem migração ou alteração de backup.
- O painel, os atalhos para a central de lançamento e os gráficos usam os mesmos motores existentes.
- Tokens substituídos na fonte; estilos de componentes mantidos no CSS global. Nenhuma dependência ou fonte remota adicionada.
