# VBA Code (vbacode)

Editor, analisador estático e ambiente de desenvolvimento para código **VBA** (Visual Basic for Applications), com leitura e escrita reais de projectos Office (`.xlsm`, `.xlsb`, `.xls`, `.xlam`, `.docm`, `.dotm`, `.pptm`, `.potm`), interface desktop Electron e uma camada de IA opcional que nunca expõe chaves ao frontend.

O projecto nasceu de um editor visual e foi reconstruído em torno de um motor próprio de **MS-OVBA**, análise estática local e um contrato IPC seguro. O núcleo é gratuito e utilizável profissionalmente; a IA é uma camada Premium opcional (BYOK nesta versão, com quotas e cache já implementados).

## O que está implementado

**Edição**

- Editor Monaco com destaque de sintaxe VBA, indentação automática, numeração de linhas, pesquisa/substituição nativas, múltiplos separadores, undo/redo e minimapa.
- **Intelligence ao digitar**: widget de sugestões, hover, assinatura, ir para definição e sugestões inline locais de fecho de blocos (`End If`, `End Sub`, `Next`, `Loop`, etc.), aceites com `Tab`; a IA inline é opcional (BYOK).
- Autocompletar de palavras-chave, funções e constantes VBA, membros de objectos conhecidos (`Application`, `Range`, `Worksheet`, `Workbook`, `Dictionary`, `Recordset`, formulários) e símbolos públicos do projecto.
- Ajuda de assinatura, ir para definição, localizar referências, hover, símbolos do documento, regiões dobráveis e formatação de documento/intervalo (`Shift+Alt+F`).
- Diagnósticos locais: blocos não fechados, procedimentos aninhados, duplicações, `Option Explicit` em falta, variáveis não usadas, atribuições a constantes, sombreamento, strings não fechadas.
- **Biblioteca offline**: 8 snippets e 4 templates (módulo, classe, relatório, callbacks RibbonX) com pesquisa, inserção no cursor e criação de módulo a partir de template.
- Tema escuro e claro, com a identidade visual original preservada (verde `#34c78d`, fundo profundo, cantos discretos).

**RibbonX**

- Designer visual com separadores, grupos, botões, `toggleButton` e `editBox`; inspector de propriedades, arrastar controlos e pré-visualização do XML.
- Geração automática de stubs VBA num módulo `RibbonCallbacks`, sem duplicar procedimentos existentes.
- Escrita da parte `customUI/customUI.xml` e da relação OPC em `_rels/.rels`, com destino relativo (obrigatório para o Excel reconhecer o Ribbon).
- Preservação de Ribbons externos com elementos não suportados; o designer avisa e não substitui o XML sem intenção.
- Exportação `.xlam` a partir do livro `.xlsm`, com conversão de pacote OOXML, verificação pós-exportação e validação real no Excel.
- Validação real: o separador criado foi aberto no Excel 16.0; o `.xlam` exportado abriu como suplemento com o mesmo separador. Evidência em [RIBBON](docs/RIBBON.md).

**Web Surface (opcional)**

- Feature instalável em **Extensions → Features**; por omissão está desligada.
- Editor de `index.html`, `surface.css` e `surface.js` no mesmo layout, com
  tabs, numeração de linhas e preview isolado em `iframe` sandbox.
- Contrato de host `vbacode.cell.get/set`, `vbacode.run(macro)` e
  `vbacode.toast`; no preview `run()` devolve `host: 'preview'` e nunca finge
  executar macros.
- Contrato TypeScript gerado a partir dos procedimentos públicos do projecto,
  exportação do HTML e persistência em `localStorage`.
- **Importação de extensões web**: uma pasta local (HTML/CSS/JS/JSON/SVG/Markdown)
  pode ser ligada ao projecto, editada na surface e gravada de volta; a IA recebe
  os ficheiros como contexto. A pasta é autorizada no processo principal e
  caminhos fora da raiz, links simbólicos e binários são rejeitados.
- A surface é uma fatia própria, não um “app builder” WebView2 nativo: o `vbacode`
  continua a ser o editor e o verificador do ficheiro; a surface é adicional.
  A importação de extensões prepara o projecto web, mas não embebe o controlo
  Edge WebView2 dentro do Excel/VBA.

**Extensões, skills e GitHub**

- **Hub de Extensions** com três abas: Features, Developer extensions e Skills.
  Web Surface e GitHub são instaláveis; desinstalar esconde a vista e preserva
  os dados do projecto.
- **Extensões VBA declarativas**: uma pasta com `vbacode-extension.json` pode
  contribuir comandos (`insertText`, `createModule`, `runMacro`), snippets e
  templates. A API v1 valida limites e não executa JavaScript arbitrário no
  editor. Referência em [EXTENSIONS](docs/EXTENSIONS.md) e exemplo em
  `examples/hello-vba`.
- **Skills**: pastas com `SKILL.md` são instaladas, activadas e injectadas no
  contexto do AI Assistant (até 30.000 caracteres), sem execução de código.
- **GitHub**: ligação por PAT guardado no processo principal, detecção de
  repositório, alterações, commits e push para `origin`. Ver
  [GITHUB](docs/GITHUB.md).

**Projectos VBA**

- Leitura de contentores ZIP/OOXML e OLE/CFB, com mapeamento de code pages (incluindo recuperação de UTF-8 mal declarado como cp1252).
- Escrita que preserva o resto do ficheiro: apenas o `vbaProject.bin` é re-empacotado e só os módulos alterados são reescritos.
- Criação, renomeação e **eliminação** de módulos, com actualização do `dir`, do `PROJECT`, do `PROJECTwm` e remoção do stream OLE. Formulários eliminados removem também o designer; a operação é recusada para módulos `document`/`ribbon`.
- Importação/exportação de `.bas`, `.cls` e `.frm` (o `.frm` importa o código; o designer binário `.frx` não é reconstruído e o utilizador é avisado).
- Formulários: o designer binário (`VBFrame`, `f`, `o` e streams de controlos) é lido como metadados (título e dimensões) e **nunca é reescrito** ao editar código. A gravação compara todos os streams do designer com o original e cancela a operação se um único byte mudar.
- Avisos de integridade: ficheiro aberto no Excel (`~$`), bloqueio exclusivo, assinatura digital presente (uma gravação invalida a assinatura) e formulários sem stream binário de controlos.
- Backup automático antes de cada gravação (10 versões por projecto), com histórico e restauro na janela **Projecto**, escrita atómica (ficheiro temporário imprevisível + `rename`) e verificação pós-escrita por releitura integral, incluindo conteúdo **byte a byte** dos módulos não editados.
- Módulos alterados são gravados sem performance cache (`0xFFFFFFFF`), evitando que o VBE execute código compilado antigo.

**Execução VBE (Windows + Excel)**

- `View → Run / Compile…` (ou `F5`) lista macros públicas sem parâmetros em módulos standard e executa-as numa instância invisível do Excel.
- Compilação real do projecto no VBE; execução com `Application.Run`, erros devolvidos à consola **Output** e tempo de cada operação.
- O livro é aberto sem guardar alterações no fim; caixas de diálogo (`MsgBox`, `InputBox`, erros de compilação) são limitadas por um timeout que termina apenas a instância de Excel criada para o efeito.
- A execução é bloqueada quando a análise local encontra erros, para evitar diálogos modais do VBE.

**Interface e confiança**

- Interface em **inglês por omissão**, com português opcional em
  **Preferences → Language**; a escolha persiste e aplica-se sem reiniciar.
- Activity bar com Explorer, Find, Project, Extensions, Web Surface (se
  instalada), Source Control (se instalado), Library, Ribbon Designer e
  Preferences.
- Explorer, AI Assistant e consola redimensionáveis (arrastar, setas ou duplo clique para repor), com tamanhos persistidos entre sessões.
- Abas com scroll horizontal quando não cabem na largura; nunca comprimem nem
  criam scroll vertical.
- Canto superior direito com alternância de tema e mostrar/ocultar AI Assistant; no Windows, minimizar/maximizar/fechar são os controlos nativos do `titleBarOverlay`, sem duplicação.
- **Abrir no Excel** na janela Projecto: abre o ficheiro em disco com a aplicação associada, sem passar pelo VBE.
- **Project Health** (`View → Project Health…`, `Ctrl+Shift+H`): score de confiança do ficheiro, estrutura OVBA, gravação verificada, designers de formulário, assinatura, backups, análise local, avisos e runtime VBE; relatório Markdown copiável e exportável.

**Segurança e limites**

- Processo renderer isolado (`contextIsolation`, `sandbox`, sem `nodeIntegration`), preload mínimo e validação de remetente em todos os canais IPC.
- Navegação, janelas novas, webviews e permissões do Chromium bloqueadas; CSP restritiva.
- Limites explícitos: ficheiro 200 MB, contentor 256 MB, código 64 MB, 5 000 módulos; importação 100 ficheiros/16 MB; IA 100 mensagens, 4 MB por mensagem, 8 MB de contexto, 16 MB de resposta e 3 pedidos concorrentes.
- Chaves de IA ficam no processo principal; `baseUrl` arbitrário só é aceite para o fornecedor `custom`.

**IA (opcional)**

- Pedidos processados exclusivamente no processo principal; a chave nunca chega ao renderer.
- Fornecedores OpenAI, Gemini, Anthropic e endpoint compatível com OpenAI (`custom`).
- Streaming SSE, cancelamento, cache de 24 h, estimativa/consumo de tokens e quota mensal.
- Se o fornecedor estiver indisponível, o editor continua totalmente funcional.

## Requisitos

- Node.js 20+ e npm.
- Windows, macOS ou Linux para editar e gravar. A gravação de ficheiros Office não exige Office instalado.
- Compilação e execução VBE exigem **Windows + Microsoft Excel**. A aplicação edita e analisa sem Office; a ponte VBE é opcional.
- Para abrir projectos protegidos por palavra-passe, o Excel pode pedir credenciais; nesse caso a execução termina por timeout e deve ser feita no Excel.

## Descarregar

A primeira release pública é Windows x64, sem assinatura Authenticode:

- [Release mais recente](https://github.com/ricardocamisa/vbacode/releases/latest)
- [Notas desta versão](docs/RELEASE.md)
- Instalador: `vbacode-1.2.0-setup.exe` + `SHA256SUMS.txt` na release.

Enquanto não houver certificado, o SmartScreen pode mostrar “Editor
desconhecido”. Verificar sempre o SHA-256 publicado.

## Instalação e execução

```bash
git clone https://github.com/ricardocamisa/vbacode.git
cd vbacode
npm install
npm run dev        # desenvolvimento
npm run build      # typecheck + build de produção
npm start          # pré-visualizar o build
npm test           # testes unitários, integração e desempenho
npm run benchmark  # apenas benchmarks, com métricas em /tmp/vbacode-perf.json
```

Empacotamento:

```bash
npm run build:win
npm run build:mac
npm run build:linux
```

## Configurar a IA

1. Abrir **Preferências → Inteligência Artificial**.
2. Escolher fornecedor, modelo e, se necessário, `baseUrl`.
3. Introduzir a chave API e guardar. A chave é cifrada com `safeStorage` do sistema quando disponível; caso contrário é guardada com ofuscação e o estado real é mostrado na interface.
4. Ajustar temperatura, `maxTokens`, quota mensal e cache.
5. Usar os botões _Explicar_, _Optimizar_, _Corrigir_, _Documentar_, _Testes_ ou _Refactor_ no painel de IA.

Valores de referência:

| Fornecedor | `baseUrl`                                   | Modelos de exemplo            |
| ---------- | ------------------------------------------- | ----------------------------- |
| OpenAI     | `https://api.openai.com/v1`                 | `gpt-4.1-mini`, `gpt-4o-mini` |
| Gemini     | `https://generativelanguage.googleapis.com` | `gemini-2.5-flash`            |
| Anthropic  | `https://api.anthropic.com`                 | `claude-sonnet-4-5`           |
| Custom     | endpoint compatível OpenAI                  | conforme o serviço            |

A chave Gemini é enviada no cabeçalho `x-goog-api-key`, nunca no URL. O modo actual é **BYOK** (o utilizador fornece a chave); a arquitectura já separa quota, consumo e fornecedor para uma subscrição gerida no futuro.

## Estrutura

```
src/core/vba/            motor independente de UI (modelo, OVBA, parser, analyzer, formatter)
src/main/                Electron main, IPC, serviços de projecto, settings e IA
src/preload/             ponte mínima e tipada (sem fs arbitrário)
src/renderer/            React + Monaco, componentes e hooks
src/shared/api.ts        contrato IPC único
tests/unit|integration|performance
docs/                    auditoria, arquitectura, IA e roadmap
```

Documentação detalhada: [HARDENING](docs/HARDENING.md), [AUDIT](docs/AUDIT.md), [ARCHITECTURE](docs/ARCHITECTURE.md), [AI](docs/AI.md), [RIBBON](docs/RIBBON.md), [RUNTIME](docs/RUNTIME.md), [UI](docs/UI.md), [EXTENSIONS](docs/EXTENSIONS.md), [GITHUB](docs/GITHUB.md), [COMMERCIAL](docs/COMMERCIAL.md), [MARKET](docs/MARKET.md), [ROADMAP](docs/ROADMAP.md).

## Limitações conhecidas

- A compilação/execução VBE exige Windows e Microsoft Excel. A lista de macros cobre apenas procedimentos públicos sem parâmetros; não substitui breakpoints, `Immediate Window` nem debug passo a passo.
- Um `MsgBox`/`InputBox` ou erro de compilação bloqueia até ao timeout de 45–60 s; a instância de Excel criada pela ponte é terminada, sem tocar noutros Excel abertos.
- RibbonX suporta actualmente separadores, grupos, botões, `toggleButton` e `editBox`. Menus, dropdowns, controlos dinâmicos e imagens personalizadas ainda não estão implementados.
- A exportação `.xlam` converte apenas livros `.xlsm`; `.xlsb` e `.xls` não são convertidos.
- O Ribbon foi validado em Excel `.xlsm` e no `.xlam` exportado (16.0 x86); Word e PowerPoint ainda não têm validação real nesta vaga.
- Formulários **importados** não preservam o designer binário (`.frx`): entra apenas o código. A eliminação remove o designer associado de forma intencional e consistente.
- Atalhos são os do Monaco/VBE; ainda não existe um editor gráfico de keybindings.
- O histórico de versões lista e restaura os backups automáticos; não faz diferenças entre versões nem restauro selectivo por módulo.
- O âmbito é edição, verificação e execução VBA. Não gera aplicações Ribbon + WebView2 nativo como o Ribdim nem apps HTML embebidas dentro do Excel como o Websheet; a Web Surface importa e edita a pasta web do projecto, mas o controlo Edge WebView2 dentro do livro exigiria um host COM/ActiveX externo, que não é instalado pelo vbacode.
- A facturação/subscrição gerida por servidor não faz parte desta versão; o modo é BYOK com quota local, sem mecanismos de licenciamento apresentados como seguros.
- O fixture `tests/fixtures/sample.xlsm` é um livro real usado para validar o motor; contém dados de um projecto escolar e não deve ser redistribuído numa versão pública sem ser substituído por um livro sintético.

## Qualidade

Este repositório é validado por `npm run typecheck`, `npm run lint`, `npm test` (63 testes automáticos; o teste manual de Excel fica opt-in) e `npm run build`. Os testes de integração escrevem projectos reais e comparam o resultado com o motor de leitura, incluindo a preservação byte a byte dos designers de formulário. A ponte VBE foi validada com Excel 16.0: compilação (`VBE_COMPILED`) e execução de `OutrasFuncoes.AddFormulas` (`VBE_RUN_OK`). O RibbonX foi validado no Excel real e documentado em [RIBBON](docs/RIBBON.md). Métricas de referência e metodologia estão em [HARDENING](docs/HARDENING.md) e [AUDIT](docs/AUDIT.md).
