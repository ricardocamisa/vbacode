# Interface

A interface segue o vídeo de lançamento do VBACODE (`0_RoOfoGAwc`): titlebar de 44 px, activity bar de 44 px, Explorer de 252 px, abas de 36 px, editor Monaco em `#1e1e1e`, consola preta e painel de IA de 330 px. O acento é `#34c78d`; a paleta é próxima do VS Code, não o antigo tema verde-tintado.

## Estrutura

- **Titlebar** `#0a0a0a`: menus `File`, `Edit`, `Selection`, `View`, wordmark `VBACODE` centrado, controlos de janela.
- **Activity bar** `#171717`: Explorer, Find module, Project and versions, Library, Preferences.
- **Explorer** `#171717`: raiz `VBAProject (nome)`, grupos colapsáveis (`Microsoft Excel Objects`, `Forms`, `Modules`, `Class Modules`, `Ribbon Customization`) com contagens, ícones coloridos, extensões, criação, importação e menu de contexto.
- **Abas** 36 px: activa `#0c0c0c`, inactivas `#111111`; editor `#1e1e1e` com Monaco, minimapa e barra de estado do editor.
- **Consola** 128 px: `Output` e `Problems` funcionais, contagens, diagnóstico clicável e linhas `[VBE]` da execução.
- **AI Assistant** 330 px: orb verde, quick actions, composer `Auto`, contexto do módulo e autoria `VBACODE AI`; a chave é BYOK e nunca chega ao renderer.
- **Estados iniciais**: wordmark grande, `Select Excel Project` e cartões `Module`/`Class`/`Form` em `Start Coding`.
- **Formulários**: ao abrir um `.frm`, uma faixa `FORM DESIGNER` mostra caption e dimensões lidas do `VBFrame`; o designer binário continua preservado byte a byte e não é editável na aplicação.
- **Temas**: escuro principal e claro, ambos com o mesmo layout.

## Desvios deliberados

- `View → Run / Compile…` e o diálogo `Run & Compile` são uma adição funcional; não existem no vídeo.
- A consola não inventa um separador `VBA Extraction`; mostra `Output`/`Problems` reais.
- O painel de IA não usa as marcas Antigravity/Gemini mostradas no vídeo; mantém `VBACODE AI` e BYOK.
- Não há status bar inferior, tal como no vídeo.

## Validação

Capturas de 2026-12-04: estado inicial escuro, projecto aberto com Explorer/abas/Monaco/consola, tema claro, AI gate sem chave, `Start Coding` e diálogo `Run & Compile`. `npm run typecheck`, ESLint, 52 testes e `npm run build` passam.
