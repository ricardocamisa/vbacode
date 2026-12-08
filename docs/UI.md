# Interface

A interface segue o vídeo de lançamento do VBACODE (`0_RoOfoGAwc`): titlebar de 44 px, activity bar de 44 px, Explorer de 252 px, abas de 36 px, editor Monaco em `#1e1e1e`, consola preta e painel de IA de 360 px. O acento é `#34c78d`; a paleta é próxima do VS Code, não o antigo tema verde-tintado.

## Estrutura

- **Titlebar** `#0a0a0a`: menus `File`, `Edit`, `Selection`, `View`, wordmark `VBACODE` centrado. No canto superior direito: alternância Sol/Lua do tema, mostrar/ocultar AI Assistant. No Windows os controlos minimizar/maximizar/fechar são os nativos do `titleBarOverlay` (44 px, símbolos adaptados ao tema); os controlos React só existem fora do Windows. Preferences continua na activity bar e em `View → Preferences…`.
- **Activity bar** `#171717`: Explorer, Find module, Project and versions, Extensions, Web Surface (se instalada), Source Control (se instalado), Library, Ribbon Designer, Preferences.
- **Língua**: inglês por omissão; `View → Preferences… → Language` alterna para português sem reiniciar. O dicionário cobre o shell, Welcome, StatusBar, Preferences, command palette, painéis novos, Project Manager e Run & Compile. Web Surface, Ribbon Designer, Project Health e alguns diagnósticos da consola ainda têm texto em português.
- **Explorer** `#171717`: raiz `VBAProject (nome)`, grupos colapsáveis (`Microsoft Excel Objects`, `Forms`, `Modules`, `Class Modules`, `Ribbon Customization`) com contagens, ícones coloridos, extensões, criação, importação e menu de contexto. Renomeação por duplo clique, `F2` ou menu de contexto, directamente no item (sem popup); `Enter` confirma, `Escape` cancela e o blur confirma.
- **Library**: ocupa a largura do `sidebar-wrap` e não tem largura fixa; em layouts estreitos não transborda para a consola.
- **Abas** 36 px: activa `#0c0c0c`, inactivas `#111111`; editor `#1e1e1e` com Monaco, minimapa e barra de estado do editor. As abas não encolhem: com overflow aparece scroll horizontal fino, nunca vertical.
- **Consola** 128 px por omissão: `Output` e `Problems` funcionais, contagens, diagnóstico clicável e linhas `[VBE]` da execução.
- **AI Assistant** 360 px por omissão: orb verde, quick actions, composer `Auto`, contexto do módulo e autoria `VBACODE AI`; a chave é BYOK e nunca chega ao renderer.
- **Painéis redimensionáveis**: Explorer 180–440 px, AI Assistant 280–560 px e consola 80–420 px. Arrastar o separador, usar as setas com o separador focado (`Shift` para passos maiores) ou duplo clique para repor. O tamanho fica em `localStorage` (`vbacode.layout.v1`) e sobrevive a reinícios.
- **Web Surface (opcional)**: o activity item só aparece depois de instalar a feature em **Extensions → Features**. Abre um editor de `index.html`/`surface.css`/`surface.js` com preview isolado em `iframe` sandbox, sem rede. `Pasta web` importa uma pasta local como extensão do projecto: os ficheiros de texto são listados, editáveis e podem ser guardados de volta na pasta original; a pasta é autorizada pelo processo principal com um token opaco. O contrato do host expõe `vbacode.cell.get/set`, `vbacode.run(macro)` e `vbacode.toast`; no preview `run()` devolve sempre `host: 'preview'` e não finge executar macros. O contrato TypeScript inclui os procedimentos públicos do projecto aberto. O HTML pode ser exportado e o conteúdo persiste em `localStorage` (`vbacode.web-surface.v1` e `vbacode.web-surface.extension.v1`). Com uma extensão aberta, a IA recebe os ficheiros web como contexto adicional (limite de 120 KB, com truncagem explícita).
- **Extensions**: hub com Features, Developer extensions e Skills. Features instala/remove Web Surface e GitHub; Developer extensions instala uma pasta com `vbacode-extension.json` e lista comandos, snippets e templates; Skills instala `SKILL.md`, activa, lê e remove. Uma extensão desactivada desaparece da command palette sem reiniciar.
- **Source Control**: ligação GitHub por PAT, repositórios, estado do repo, alterações, mensagem de commit, commit/push e últimos commits. O token fica no processo principal.
- **Ribbon Designer**: `View → Ribbon Designer` ou o ícone na activity bar; separadores, grupos, controlos, inspector, drag-and-drop, pré-visualização `customUI.xml` e geração de callbacks.
- **Project Health**: `View → Project Health…` ou `Ctrl+Shift+H` abre um relatório de confiança do ficheiro com estrutura OVBA, gravação verificada, designers de formulário, assinatura digital, backups, análise local, avisos de integridade e runtime VBE. Mostra um score, lista formulários e avisos, copia o relatório em Markdown e exporta `.md`.
- **Projecto**: a janela `Project and versions` mostra o ficheiro actual, versões anteriores, `Abrir no Excel` (aplicação associada), exportação de módulos e `.xlam`.
- **Estados iniciais**: wordmark grande, `Select Excel Project` e cartões `Module`/`Class`/`Form` em `Start Coding`.
- **Formulários**: ao abrir um `.frm`, uma faixa `FORM DESIGNER` mostra caption e dimensões lidas do `VBFrame`; o designer binário continua preservado byte a byte e não é editável na aplicação.
- **Temas**: escuro principal e claro, ambos com o mesmo layout; o botão da titlebar alterna e mostra o estado actual.

## Desvios deliberados

- `View → Run / Compile…` e o diálogo `Run & Compile` são uma adição funcional; não existem no vídeo.
- `Project Health` é uma adição funcional e o principal diferencial de confiança; não existe no vídeo.
- A consola não inventa um separador `VBA Extraction`; mostra `Output`/`Problems` reais.
- O painel de IA não usa as marcas Antigravity/Gemini mostradas no vídeo; mantém `VBACODE AI` e BYOK.
- A status bar inferior é uma adição funcional (módulos, code page, posição,
  tempos, erros e estado de gravação); no vídeo não existe.
- A Welcome screen, a command palette e a pesquisa global são adições
  funcionais que mantêm a mesma linguagem visual do editor.

## Validação

Capturas de 2026-12-07: Welcome limpo sem Explorer, editor com abas e barra de
estado, command palette com 15 comandos, Web Surface v0.2 com split e preview,
Web Surface com extensão (`demo-web`) e ficheiros HTML/CSS/JS, Ribbon Designer
activo na activity bar, rename inline em `Utils`, Library e consola sem
sobreposição, e `If True Then` → ghost text `End If` aceite com `Tab`.
`npm run typecheck`, ESLint, **63 testes** e `npm run build` passam.
A validação visual de 2026-12-08 confirmou o hub de Extensions (Features,
Developer extensions e Skills), instalação de Web Surface e GitHub, o painel
Source Control, o overflow horizontal das abas e a alternância EN/PT com
Preferências e Project Manager traduzidos.
