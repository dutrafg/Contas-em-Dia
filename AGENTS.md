# Padrão permanente deste projeto

- Mantenha o código identado e formatado em todas as alterações.
- Escreva comentários curtos em português claro para explicar a responsabilidade de cada função e as decisões de implementação que não sejam óbvias.
- Ao criar uma função nova, já inclua seu comentário; ao alterar a função, atualize o comentário para refletir o comportamento real.
- Evite comentários que apenas repitam o nome da função ou prometam comportamento ainda não implementado.
- Preserve a separação entre núcleo, regras financeiras, backup, diagnóstico e interface.
- Registre eventos e erros de novos recursos no módulo correspondente, sem incluir dados financeiros sensíveis nos logs.
- Antes de entregar, execute `npm test`, `npm run build` e atualize o HTML de homologação.

## Regra principal: diagnóstico acompanha cada função

- Toda função nova ou alteração funcional deve incluir telemetria por módulo e uma verificação correspondente no diagnóstico (cenário sintético, integridade de dados, verificação de controles ou estado real, conforme aplicável).
- Atualize o relatório JSON e os testes automatizados no mesmo trabalho. Não marque uma função como testada quando a verificação apenas examina a existência do controle.
- Não execute testes que alterem dados financeiros reais: use cenários isolados e identifique os limites da verificação.
