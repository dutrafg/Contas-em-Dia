# Contas em Dia 1.7.0 RC9

Checkpoint de homologação derivado do HTML RC8 anexado. Requer Node.js 24 para testes e ferramentas de desenvolvimento. O aplicativo compilado usa APIs nativas do navegador.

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
