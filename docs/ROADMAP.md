# Roadmap

## v1.0 — base profissional (actual)

- Motor MS-OVBA próprio com leitura/escrita verificada.
- Análise estática offline e language services Monaco.
- Import/export, criação, renomeação, eliminação, backups e escrita atómica.
- UI desktop com temas, tabs persistentes, painel de problemas e status bar com métricas.
- Gateway de IA com quatro adaptadores, streaming, cache, quota e chaves cifradas.
- Testes unitários, integração, desempenho, lint e build limpos.

## v1.0.1 — hardening (concluído em 30/11/2026)

- Writer MS-OVBA corrigido para eliminação/renomeação de módulos e formulários, `PROJECTwm`, `dir` e entradas CFB marcadas.
- Recusa explícita de recriar um módulo eliminado na mesma gravação (duas gravações obrigatórias).
- Persistência com limites, escrita atómica, verificação byte a byte dos módulos não editados e guardas de caminho.
- Sandbox global, validação de remetente IPC, permissões/navegação/webviews bloqueadas e CSP reforçada.
- Gateway de IA com `baseUrl` restrito, validação de URL e limites de mensagens/resposta/concorrência.
- `Property Get/Let/Set`, `Private Type/Enum`, `VB012`, `VB013` e `analyzeProject`.
- Histórico de backups com restauro na janela Projecto.
- Validação com Excel real em seis cenários; suite em 32 testes.

## v1.0.2 — paridade RibbonX inicial (30/11/2026)

- Modelo, parser e builder RibbonX em `src/core/vba/ribbon.ts`, com botões,
  `toggleButton`, `editBox`, callbacks e limites.
- Escrita verificada da parte `customUI/customUI.xml` e da relação OPC em
  `_rels/.rels`, com destino relativo e recusa em `.xls`/CFB.
- Designer visual com separadores, grupos, inspector, drag-and-drop e
  pré-visualização do XML; geração de stubs em `RibbonCallbacks`.
- Biblioteca offline com 8 snippets e 4 templates, pesquisa e inserção no
  cursor.
- Exportação `.xlam` por conversão de pacote, com verificação pós-exportação
  e validação real no Excel como suplemento.
- Correção de relação OPC encontrada na validação real: o Excel ignorava um
  `Target` absoluto; o separador passou a aparecer no Excel 16.0.
- Suite em 48 testes, typecheck/lint/build limpos; teste manual de Excel
  opt-in.

## v1.1 — paridade e produtividade

- RibbonX completo: menus, dropdowns, galerias, controlos dinâmicos
  (`getLabel/getEnabled/getVisible`), imagens personalizadas e validação XSD.
- Conversão `.xlam` a partir de `.xlsb`/`.xls` via Office, se houver procura.
- Diferenças entre versões e restauro selectivo por módulo.
- Editor de atalhos e paleta de comandos com acções VBA.
- Exportação de projecto completo e importação em lote com relatório de
  conflitos.
- Testes de interface automatizados (Playwright/Electron) e testes IPC reais,
  incluindo abertura do Ribbon no Excel por UI Automation.

## v1.2 — formulários e ficheiros complexos

- Suporte a designer de formulários (`.frx`) na importação/exportação.
- Melhor tratamento de projectos protegidos por palavra-passe (detecção e mensagem clara, sem contornar protecção).
- Assinatura/verificação de integridade dos ficheiros produzidos.
- Testes com ficheiros Office reais grandes, protegidos e malformados.

## v2.0 — integração Office (Windows)

- Compilação/execução real através do VBE/COM, sempre apresentada como execução no Office e nunca simulada.
- Depuração assistida e leitura de erros de compilação do VBE.
- Sincronização opcional com projectos abertos no Office.

## v2.x — IA Premium gerida

- Backend de identidade, subscrição, créditos e facturação; quotas por conta e por organização.
- Roteamento por custo/capacidade e fallback entre fornecedores.
- Cache semântica e avaliação de qualidade das respostas.
- Políticas de privacidade e retenção configuráveis por empresa.
