# RibbonX e biblioteca VBA

Este documento descreve a vaga de paridade RibbonX e a biblioteca offline, com
o que foi implementado, o que foi validado e o que continua fora do âmbito.

## Porque RibbonX

O Ribdim usa o designer de Ribbon como argumento central: uma aplicação VBA
sem interface própria no Office continua a parecer uma macro. O `vbacode`
opta por integrar RibbonX no mesmo motor de escrita, com uma diferença
deliberada: o XML é gerado localmente, escrito no pacote OOXML e verificado
por releitura, sem prometer compatibilidade que não tenha sido testada.

## Modelo

`src/core/vba/ribbon.ts` é independente de Electron e de React. Suporta:

- separadores, grupos e controlos `button`, `toggleButton` e `editBox`;
- `label`, `id`, `onAction`, `imageMso`, `size`, `screentip`, `supertip` e
  texto inicial de `editBox`;
- leitura de `customUI.xml` com um subconjunto conservador: elementos
  desconhecidos, `idMso` e estruturas não editáveis são reportados como
  `unsupported` e nunca reescritos automaticamente;
- geração de stubs VBA apenas para callbacks em falta, com assinaturas
  distintas por tipo de controlo;
- limites: 32 separadores, 128 grupos, 512 controlos e 2 MB de XML.

O marcador `RIBBON_MANAGED_MARKER` distingue um Ribbon criado pelo `vbacode`
de um Ribbon externo. Um Ribbon externo com elementos não suportados é
preservado; o designer mostra o aviso em vez de o substituir em silêncio.

## Persistência

`src/core/vba/ovba/writer.ts` escreve a parte `customUI/customUI.xml` e
actualiza `_rels/.rels` com a relação de extensibilidade. Regras aplicadas:

- o destino da relação é **relativo** (`customUI/customUI.xml`), como o OPC
  exige; um destino absoluto (`/customUI/customUI.xml`) faz o Excel ignorar
  a parte sem erro visível;
- `customUI14.xml` usa a relação de 2007; a parte normal usa a de 2006;
- `.xls`/CFB não aceita RibbonX e a operação é recusada com erro explícito;
- o resto do pacote é preservado; só a parte Ribbon e a relação são alteradas.

`src/main/services/projects.ts` valida o XML antes da escrita (string, 2 MB,
caminho dentro de `customUI/`, sem `..`, `\` ou NUL), recusa ficheiros sem
entrada OOXML e `verifyWrite` relê o ficheiro para confirmar que o
`customUI.xml` gravado corresponde ao enviado e que o caminho não mudou.

## Designer

`src/renderer/src/components/RibbonDesigner.tsx` oferece:

- pré-visualização com separadores, grupos e controlos;
- criação de separadores e grupos, arrastar controlos entre grupos;
- inspector de propriedades e pré-visualização do XML;
- geração de callbacks num módulo `RibbonCallbacks`;
- manutenção do XML original quando o Ribbon não é gerido pelo `vbacode`.

A vista é acessível pela ActivityBar (`Braces`) e o estado vive em
`useProject`: `ribbonDefinition`, `ribbonDirty`, `updateRibbon`,
`createRibbon` e `generateRibbonCallbacks`. O `save` inclui o Ribbon apenas
quando está alterado.

## Biblioteca offline

`src/core/vba/library.ts` inclui snippets e templates versionados no
repositório, sem rede nem subscrição:

- snippets: erros, intervalos, `Dictionary`, arrays, CSV, Outlook, ficheiros,
  folhas;
- templates: módulo standard, classe, relatório e callbacks RibbonX.

`LibraryPanel` pesquisa por título, resumo, categoria e etiquetas; snippets
são inseridos na posição do cursor e templates criam um módulo novo. Os
templates não incluem `Attribute VB_Name`: o escritor OVBA acrescenta o
atributo com o nome real do módulo, evitando duplicação ou nomes obsoletos.

## Exportação `.xlam`

`src/core/vba/ovba/addin.ts` converte o pacote `.xlsm` num suplemento
OOXML sem abrir o Excel:

- troca o tipo de conteúdo do workbook de `sheet.macroEnabled.main+xml` para
  `addin.macroEnabled.main+xml`;
- preserva `vbaProject.bin`, o `customUI.xml` e todas as restantes partes;
- recusa pacotes que não sejam livros `.xlsm` com macros, `.xlsb` ou CFB;
- relê o resultado para confirmar o tipo de conteúdo antes de devolver os
  bytes.

`exportAddin()` em `src/main/services/projects.ts` pede o destino, grava num
temporário, verifica com `isAddinPackage` e `readVbaProject` (o número de
módulos tem de ser igual), e só depois faz `rename` atómico. O renderer chama
`project.exportAddin()`, que guarda primeiro as alterações pendentes para não
exportar um estado antigo.

Validação real: o `.xlam` produzido foi aberto no Excel 16.0 como suplemento
(`IsAddin=True`), sem reparação, e o separador **VBA Code** apareceu.

![Recorte da faixa do Ribbon no suplemento .xlam](assets/xlam-excel.png)

## Validação

Automatizada:

- `tests/unit/ribbon.test.ts` — 6 testes;
- `tests/unit/library.test.ts` — 5 testes;
- `tests/unit/addin.test.ts` — 3 testes de conversão e recusa;
- `tests/integration/projects-service.test.ts` — 8 testes, incluindo
  escrita/verificação de `customUI.xml`, relação sem barra inicial e
  exportação `.xlam`;
- `tests/manual/ribbon-excel.test.ts` — teste opt-in (`VBACODE_EXCEL_CHECK=1`)
  que gera `tmp/RibbonCheck.xlsm` e `tmp/RibbonCheck.xlam`.

Suite total: **48 testes automáticos** em 9 ficheiros.

Real, com Microsoft Excel 16.0 x86:

1. o livro foi aberto com `AutomationSecurity=3` e macros desactivadas;
2. o Excel não apresentou reparação nem erro de pacote;
3. o separador **VBA Code** apareceu na faixa, com o grupo **Automação** e os
   botões **Executar** e **Actualizar**;
4. o separador foi seleccionado por UI Automation e capturado.

![Recorte da faixa com o separador VBA Code no Excel](assets/ribbon-excel.png)

Isto prova que a relação, a parte `customUI.xml` e o XML são aceites pelo
Excel real. Não prova que todos os `imageMso` ou callbacks sejam válidos: os
ícones e as acções só ficam totalmente validados quando o utilizador clica
num ambiente com as macros e os procedimentos correspondentes.

## Limites actuais

- menus, `dropDown`, galerias, `dynamicMenu`, `getLabel/getEnabled/getVisible`
  e imagens personalizadas ainda não estão no modelo;
- não há validação XSD nem pré-visualização dentro do Excel a partir da app;
- a exportação `.xlam` converte só `.xlsm`; `.xls`/`.xlsb` não são convertidos;
- o Ribbon é validado em Excel `.xlsm` e no `.xlam` exportado; Word/PowerPoint
  têm o mesmo mecanismo OPC, mas não foram testados nesta vaga;
- o designer não tem teste E2E; a evidência de UI é a captura do Excel e a
  compilação/typecheck, não uma automação de cliques na aplicação.

## Próximos passos técnicos

1. Completo do modelo RibbonX: menus, dropdowns, controlos dinâmicos,
   `idMso` editável e imagens personalizadas com `image` + `customUI/_rels`.
2. Validação XSD e um teste de fumo que abra o ficheiro no Excel e confirme
   a presença do separador por UI Automation.
3. Teste de integração do fluxo completo UI → IPC → escrita → releitura.
4. Exportação `.xlam` a partir de `.xlsb`/`.xls` via conversão explícita no
   Office, se houver procura real.
