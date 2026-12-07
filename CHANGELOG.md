# Changelog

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
