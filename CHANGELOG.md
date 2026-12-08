# Changelog

## 1.3.0 — 2026-12-08

### Adicionado

- **Hub de capacidades opcionais**: o ícone **Extensions** abre três separadores —
  Features, Developer extensions e Skills. Web Surface e GitHub passam a ser
  instaláveis e desinstaláveis, em vez de estarem sempre presentes.
- **Extensões declarativas para developers VBA**: instalação de uma pasta com
  `vbacode-extension.json`, comandos (`insertText`, `createModule`, `runMacro`),
  snippets e templates na command palette. A API v1 não executa JavaScript
  arbitrário; o exemplo está em `examples/hello-vba` e a referência em
  [EXTENSIONS](docs/EXTENSIONS.md).
- **Skills instaláveis**: pastas com `SKILL.md` (frontmatter opcional) que
  alimentam o contexto do AI Assistant, com ativação, desativação, leitura e
  remoção.
- **GitHub / Source Control**: ligação por token pessoal guardado no processo
  principal, lista de repositórios, deteção de repo, branch, ahead/behind,
  alterações, commits recentes, commit de todas as alterações e push autenticado
  para `origin`. Ver [GITHUB](docs/GITHUB.md).
- **Inglês por omissão, português opcional**: `Settings → Language` alterna a
  interface; o inglês cobre o shell, Welcome, StatusBar, Preferences, command
  palette, Project Manager, Run & Compile e os novos painéis.
- **Scroll horizontal nas abas**: muitas abas deixam de encolher ou de criar
  scroll vertical; a barra aparece em baixo, com 4 px.

- **Ribbon Designer na activity bar**: o designer de RibbonX passa a ter ícone
  próprio, além de `View → Ribbon Designer` e da command palette, com estado
  vazio e criação de Ribbon para projectos sem `customUI`.
- **Extensões web no Web Surface**: importação de uma pasta local como
  extensão do projecto (HTML/CSS/JS/JSON/SVG/Markdown), lista de ficheiros
  editável, recarregamento a partir do disco, gravação do ficheiro activo na
  pasta original e persistência local. A importação usa uma pasta autorizada
  pelo processo principal e um token opaco; caminhos fora da raiz, links
  simbólicos e ficheiros binários são rejeitados.
- **Contexto web para a IA**: enquanto a Web Surface está aberta, o painel de
  IA recebe os ficheiros da extensão (até 120 KB, com marca de truncagem) e
  pode analisar ou propor edições ao HTML/CSS/JS em conjunto com o módulo VBA
  activo.

### Alterado

- **Renomeação inline no Explorer**: duplo clique ou `F2` transforma o item
  seleccionado num campo de edição; `Enter` confirma, `Escape` cancela e o
  clique fora confirma. O popup de 380 px foi removido.
- **Library**: deixa de ter largura fixa de 320 px e passa a respeitar a
  largura do `sidebar-wrap`; o `overflow` fica contido e a consola mantém a
  largura total.
- **Web Surface opcional**: a feature vem desligada por omissão; quem já a usava
  instala-a no hub de Extensions uma vez. Desinstalar esconde a vista sem apagar
  a pasta web importada.
- **Abas**: passam a `flex-wrap: nowrap` com scroll horizontal e cada aba
  mantém largura própria, em vez de comprimir.

### Corrigido

- O painel de bibliotecas deixa de transbordar sobre a consola em layouts
  estreitos.
- O menu de contexto do Explorer volta a abrir a edição inline sem perder o
  foco.

## 1.2.0 — 2026-12-07

### Adicionado

- **Pesquisa global** (`Ctrl+Shift+F`) por módulos, símbolos (`@`) e linhas de
  código (`#`), com resultados localizados por módulo e linha.
- **Command palette** (`Ctrl+Shift+P`) com 15 comandos: abrir, guardar, compilar
  e executar, formatar, pesquisar, Project Health, exportar módulos e `.xlam`,
  Web Surface, Ribbon, consola, IA, preferências e gestão do projecto.
- **Welcome screen** com projectos recentes, acções rápidas e proposta de valor
  quando não há projecto aberto.
- **Barra de estado** ligada ao editor: módulos, code page, módulo activo,
  linha/coluna, tempos de análise/leitura/gravação, erros, avisos, estado de
  gravação e caminho do ficheiro.
- Atalhos `Ctrl+W`, `Ctrl+Tab`/`Ctrl+Shift+Tab`, `Ctrl+J`, `Ctrl+,`,
  `Ctrl+Shift+H` e `Shift+Alt+F`.
- **Web Surface v0.2**: split vertical redimensionável e persistente,
  `Tab`/`Shift+Tab` no editor de código, captura de erros do preview e execução
  real de macros VBA com confirmação por chamada; o preview responde ao host em
  vez de simular resultados. O contrato expõe `macros` e lista apenas
  procedimentos públicos sem parâmetros, e o demo escolhe o primeiro disponível.
- Project Health acessível pela command palette e pelo menu `View`.

### Alterado

- Monaco passa de `editor.all` para contribuições modulares e é carregado em
  lazy com `EditorArea`; o bundle inicial desce de um único ficheiro de
  7,95 MB para 0,89 MB + 6,85 MB carregados apenas com projecto aberto.
- Símbolos por módulo passam a ter cache invalidado por conteúdo, evitando
  reparsear todos os módulos a cada alteração.
- Abas passam a mostrar o indicador de alterações e o botão de fechar em
  simultâneo; fecho também por clique central.
- Indicador de alterações na titlebar passa a `N por guardar`; o toggle de IA
  usa o ícone `Sparkles` para não se confundir com o de maximizar.
- A activity bar só mostra Explorer, pesquisa, gestão e Library quando há
  projecto; na Welcome ficam apenas Web Surface e Preferências.
- A suite de testes corre um ficheiro de cada vez para que os orçamentos de
  performance não dependam de contenção de CPU/disco; os limites mantêm-se.

### Corrigido

- Sugestões inline de fecho VBA aceites com `Tab` validadas no editor real
  (`If True Then` → `End If`).
- Erros do preview da Web Surface deixam de falhar silenciosamente.
- Correcção da lista de símbolos quando a pesquisa é apenas `@` e da pesquisa
  vazia, que passa a listar só módulos.
- Recentes passam a eliminar duplicados com o mesmo caminho escrito com `/` ou
  `\`, mantendo a entrada mais recente.

## 1.1.0 — 2026-12-07

### Adicionado

- **Web Surface**: editor de `index.html`/`surface.css`/`surface.js` com
  preview isolado, contrato `vbacode.cell` / `vbacode.run` / `vbacode.toast`,
  exportação HTML e persistência local.
- **Intelligence ao digitar**: sugestões de fecho de blocos VBA (`End If`,
  `End Sub`, `Next`, `Loop`, etc.) e sugestões inline por IA (BYOK), aceites
  com `Tab`.
- Contribuições de editor do Monaco (`editor.all`), ativando widget de
  sugestões, hover, signature help, ir para definição e inline completions.
- Workflow de release por tag e documentação de publicação.

### Alterado

- Titlebar no Windows volta ao `titleBarStyle: 'hidden'` com
  `titleBarOverlay` nativo; os controlos React deixam de ser desenhados nessa
  plataforma, eliminando os ícones duplicados.
- CSP passa a permitir scripts nonce apenas no preview da Web Surface e
  `frame-src` para `self`/`data`/`blob`, mantendo o resto restritivo.
- Versão do produto sobe para `1.1.0`.

### Corrigido

- Removida a duplicação dos botões minimizar/maximizar/fechar no Windows.
- O Monaco deixa de carregar apenas a API sem as contribuições de inteligência.
- O fixture `tests/fixtures/sample.xlsm` foi reposto depois de um teste manual
  que o tinha alterado em memória.
