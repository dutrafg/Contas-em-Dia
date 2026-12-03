# Contas em Dia 1.7.0 RC15

Candidata de homologação baseada na RC14. Use Node.js 24.

## Build e testes

    npm ci
    npm run lint
    npm run format:check
    npm run build
    npm test
    npm run test:coverage
    npm run test:mutation
    npx --no-install playwright-core install chromium
    npm run test:browser

No Linux, instale dependências com playwright-core install --with-deps chromium se necessário. Para usar Chromium já instalado, defina CED_BROWSER_EXECUTABLE com o caminho do binário. CED_EVIDENCE especifica o caminho do JSON dos testes Node. A suíte de navegador cria uma origem local temporária, usa um perfil sintético e grava JSON e PNG em browser-results/. Verificações bloqueadas continuam pendentes mesmo quando o executor retorna sucesso.

O build reúne seções por responsabilidade em um escopo privado na ordem definida em src/ordem.json. O HTML de homologação pode ser aberto como arquivo. A versão PWA usa IndexedDB e Service Worker em origem segura. O HTML local e a origem hospedada usam armazenamentos independentes.

## Preview e rollback

- Na pasta do projeto, execute python3 -m http.server 8080 --bind 127.0.0.1 --directory dist/pwa e abra http://localhost:8080/.
- Para testar subdiretório, sirva uma pasta que contenha a distribuição em Contas-em-Dia/ e abra http://localhost:8080/Contas-em-Dia/. A suíte automatizada usa esse caminho.
- Em um projeto isolado de preview do Vercel, configure a pasta do checkpoint como raiz, npm run build como comando e dist/pwa como saída. Em GitHub Pages, use somente dist/pwa como conteúdo do ambiente de homologação.
- Para reverter o preview, restaure o conjunto completo da build anterior na mesma origem, incluindo worker e ícones. Em **Ajustes → Verificar atualização**, aguarde a disponibilidade do worker, confirme e confira versão e saldo após recarregar. Preserve o IndexedDB. Faça backup antes de testar reversão em perfil com dados importantes.

## Homologação de persistência

Execute npm run test:gate após test:browser. Na CI, o check **Gate obrigatório RC10** lê o JSON do navegador, falha quando há pendência obrigatória e preserva os artefatos. A proteção de branch pode exigir esse check e o **Executor RC10** depois de os workflows estarem ativos no branch de destino.

O teste de quota aplica limite à origem descartável e aguarda 31 segundos pela expiração da reserva do Chromium. Um banco de controle precisa retornar QuotaExceededError antes da tentativa pela interface. O teste de arquivo OPFS registra separadamente a substituição do seletor.

### Seletor nativo em navegador com interface

1. Sirva dist/pwa numa porta nova em localhost, com perfil descartável do Chrome ou Edge. Crie dois lançamentos sintéticos e faça a exportação manual de referência em Ajustes.
2. Clique em **Vincular arquivo para backup automático** e cancele o diálogo. Confirme que a exportação existente e o estado financeiro continuam disponíveis. Abra de novo e autorize somente um JSON temporário, em pasta descartável.
3. Salve dois lançamentos e confira se o JSON em disco corresponde à exportação manual, inclusive revisão. Feche o navegador, reabra a mesma origem, edite um item e confira a nova revisão e a gravação.
4. Revogue o acesso via controles do site do navegador. Faça outra alteração e verifique que o app sinaliza o backup desatualizado, conserva o último arquivo confirmado e permite exportar/restaurar manualmente. Teste autorizar de novo e também negar.
5. Renomeie o arquivo temporário fora do navegador e repita uma gravação. Registre o comportamento do sistema e se o app informa falha ou recria o destino. Confirme o fallback JSON e a integridade depois de recarregar.
6. Registre navegador, versão, sistema, resultado de cada passo e hashes dos arquivos sintéticos. Não use a origem de produção.

### Migração

A RC10 mantém esquema de backup 1 e versão física IndexedDB 2. Use backup manual da origem antiga se o preview estiver em uma origem diferente. Restaure e compare registros e saldo. Para retornar à RC9, preserve a origem, backup e o IndexedDB e troque somente o conjunto da distribuição estática.

Os testes dos relatórios no Chromium usam Python 3 para ler CSV e Poppler (pdftotext e pdftoppm) para ler e renderizar PDF. Em ambiente local, instale as ferramentas antes de npm run test:browser. Os arquivos gerados e as capturas são gravados sob o diretório de evidências. Rode npm run test:gate com os artefatos do mesmo commit. O gate permanece bloqueado até existir evidência nativa do seletor, descrita em docs/EVIDENCIA-SELETOR.md.

Para executar o teste obrigatório de migração, compile o commit histórico 0f3cc5644a08aea2a5a133c8e7a66bcaf1d60772 em uma cópia descartável da main. Passe o caminho absoluto de seu dist em CED_LEGACY_DIST para npm run test:browser. A suíte usa o mesmo localhost para os dois HTMLs e desabilita service workers nesse cenário para isolar a migração. Os testes separados cobrem atualização e rollback de Service Worker.

Na RC15, esbuild agrupa apenas os módulos ES puros em src/domain no escopo privado do HTML. O restante continua sendo carregado na ordem documentada. O build é local e serve exatamente os mesmos recursos no PWA. O seletor nativo de backup e a instalação em Windows e Android exigem comprovação em dispositivos reais.
