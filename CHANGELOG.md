# Changelog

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
