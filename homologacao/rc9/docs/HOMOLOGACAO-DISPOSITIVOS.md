# Validação nativa da RC15

Use somente dados fictícios e um perfil separado do seu navegador pessoal. Sirva o ZIP PWA por HTTPS em homologação, ou por localhost no Windows. Registre a versão do aplicativo, commit, hash do HTML, origem, dispositivo, sistema e navegador. Para Android, use HTTPS com certificado confiável.

1. No Windows, instale pelo Chrome ou Edge. No Android, instale pelo Chrome. Abra pelo ícone, confira o modo standalone, registre entradas fictícias e compare o saldo. Feche a janela, deixe o dispositivo offline e abra novamente.
2. No Windows, em **Ajustes → Vincular arquivo para backup automático**, cancele a primeira seleção e confira que nenhum backup foi gravado. Depois selecione um JSON novo em pasta temporária. Registre duas alterações e compare o JSON relido, a revisão, a contagem e o saldo com a exportação manual.
3. Feche/reabra o navegador. Altere e confirme a nova gravação. Revogue a permissão pelo navegador, teste negativa de acesso e nova autorização, e verifique que a exportação manual continua disponível em cada cenário.
4. Mova ou bloqueie apenas o arquivo temporário e teste a atualização do status. Troque de arquivo vinculado e confirme que o destino anterior permanece intacto. Restaure a cópia, confira contas e saldo após recarregar.
5. Repita a abertura após uma atualização controlada do PWA na mesma origem. Exporte uma cópia antes do rollback. Registre capturas do modo instalado, do diálogo nativo e dos passos de erro, além dos hashes e resultados sintéticos.

Envie uma evidência por ambiente com data, passos, resultados e arquivos sintéticos. O gate automatizado preserva esses passos como bloqueados até validação independente. O teste em Chromium Linux cobre as rotas e os caches, enquanto a instalação física e o diálogo externo dependem desta sessão.
