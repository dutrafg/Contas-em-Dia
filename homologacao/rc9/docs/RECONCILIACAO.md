# Reconciliação da base

- A RC8 anexada declara 1.7.0-rc.8, esquema de backup v1 e IndexedDB físico v2. O pacote não identifica um commit da RC8.
- O repositório de referência tem HEAD 0f3cc5644a08aea2a5a133c8e7a66bcaf1d60772 e package.json 1.6.8. A compilação Vite da referência produziu JS de 77,55 kB. O bundle anexado tem cerca de 226 kB incluindo estilo. As implementações divergem em cálculos, persistência e diagnóstico.
- RC8 SHA-256 0ba6a4d46b9008907de1a407d62eb71e90b30b102c1ae76dcc95b8a1d49f560a. HTML de referência 1.6.8 SHA-256 c572d90944fbe9aaa8760fc1f1347c0f433f960217f2e3232c98e4807a91d20e.
- As seções do bundle serviram para identificação inicial. Armazenamento e auditoria do IndexedDB foram extraídos da seção de ações de categorias para arquivos próprios. O restante conserva as dependências léxicas do bundle. A migração para imports e exports ES pode avançar gradualmente com contratos explícitos.
- Da distribuição de referência foram aproveitados a identidade SVG e o ponto de partida do manifest. A RC9 usa ícones PNG e um worker compatível com o fluxo de confirmação da interface. Os esquemas de dados são os mesmos da RC8.
