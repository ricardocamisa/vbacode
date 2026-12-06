# Arquitectura

## Visão em camadas

```
Renderer (React + Monaco)
   │  contrato tipado (src/shared/api.ts)
Preload mínimo (contextBridge, sem fs)
   │  IPC invoke/send
Main (Electron)
   ├── services/projects.ts   ficheiros, backups, import/export, verificação
   ├── services/settings.ts   preferências, safeStorage, quota
   └── services/ai.ts         gateway, SSE, cache, fornecedores
   │
Core VBA (sem Electron, sem UI)
   ├── model.ts / project.ts
   ├── ribbon.ts              modelo, parser, builder e callbacks RibbonX
   ├── library.ts             snippets e templates offline
   ├── ovba/ (reader, writer, dir, codepage, compress, decompress)
   └── analysis/ (lexer, parser, analyzer, formatter, builtins)
```

O `core` é testável fora do Electron. O renderer nunca importa `fs`, `electron` ou chaves; apenas o contrato em `src/shared/api.ts`.

## Web Surface

A Web Surface vive inteiramente no renderer, mas sem privilégios de Node:

- `WebSurface.tsx` compõe `index.html` + `surface.css` + `surface.js` num
  documento `srcdoc`;
- o preview corre num `iframe` com `sandbox="allow-scripts"` e sem rede;
- a CSP do renderer usa um nonce estável apenas para os scripts do preview;
  o script externo da aplicação continua limitado a `'self'`;
- o contrato `vbacode.cell/get/set`, `run()` e `toast()` é injetado antes do
  código do utilizador;
- `run()` devolve `host: 'preview'` e nunca chama IPC de execução;
- copiar o contrato usa um canal IPC mínimo (`app:copy-text`), não a permissão
  de clipboard do Chromium;
- exportar HTML reutiliza o `modules:export` já validado, com filtro `.html`.

## Modelo de dados

`VbaModule` guarda identidade lógica (`id`, `name`, `streamName`, `kind`), conteúdo sem linhas `Attribute`, atributos originais, code page e localização do stream (`sourceStreamPath`, `textOffset`). `VbaProject` reúne módulos, nome, code page, workbook e avisos. Isto permite distinguir **módulo lógico** de **stream OLE** — condição necessária para renomear, criar e eliminar sem perder o resto do ficheiro.

## Leitura (MS-OVBA)

1. Detectar OOXML (ZIP) ou OLE (CFB); localizar `vbaProject.bin` pela relação do workbook, com pontuação e fallback.
2. Ler `PROJECT` (code page, nome, tipos declarados) e `dir` (registos de módulo: nome, stream, offset de texto, tipo).
3. Para cada módulo, descomprimir a partir do offset real; validar assinatura, chunk headers, copy tokens e limites de 4096 bytes.
4. Decodificar com a code page; se o texto tiver assinatura clara de UTF-8 mal declarado, recuperar UTF-8 e registar aviso.
5. Separar `Attribute VB_*` do corpo e inferir tipo (documento, formulário, classe, módulo, ribbon).
6. Aplicar limites antes de alocar: ficheiro 200 MB, contentor 256 MB, source total 64 MB, 5 000 módulos e 64 MB de saída de descompressão. Erros de ZIP/CFB são convertidos em `ProjectReadError` com mensagem accionável.

## Escrita

- Só os módulos efectivamente alterados/criados são comprimidos.
- Um módulo reescrito passa a `[0xFFFFFFFF][CompressedContainer]` e o `dir` aponta para o offset 4: o VBE não reutiliza performance cache antigo.
- O `dir` é reconstruído por registos; registos não tocados são preservados byte a byte.
- `PROJECT` recebe as novas declarações antes de `[Host Extender Info]`; renomeações reescrevem `Module/Class/BaseClass`. `PROJECTwm` é reconstruído em ANSI + UTF-16LE para manter a janela imediata do VBE consistente.
- Eliminação marca a entrada CFB como `type=0` (`markDeleted`), remove a subárvore (incluindo o designer de formulários), atualiza `VBFrame`, reconstrói `dir`/`PROJECTwm`/`PROJECT` e faz `cfb_gc` antes de `CFB.write`. Nunca usa `splice` sobre a árvore.
- Adições usam o caminho completo `Root Entry/VBA/<nome>`; `findPath` ignora entradas eliminadas e recusa correspondências `endsWith` ambíguas.
- Eliminar e recriar o mesmo módulo na mesma gravação é recusado: o índice compilado do VBE fica inconsistente. O fluxo correcto exige guardar a eliminação e só depois criar.
- O pacote ZIP é reaberto e apenas a entrada `vbaProject.bin` é substituída (deflate nível 6).
- Quando existe RibbonX, a parte `customUI/customUI.xml` é escrita no pacote e `_rels/.rels` recebe a relação de extensibilidade com **destino relativo**. Um `Target` absoluto (`/customUI/...`) é válido em OPC mas o Excel ignora-o sem aviso; o teste de integração guarda essa regressão.
- Antes de substituir o ficheiro: backup (10), temporário imprevisível no mesmo diretório, `rename` atómico e releitura completa; compara identidade, nomes, conteúdos escritos, ausência dos eliminados e bytes de todos os módulos não editados. Qualquer divergência aborta a gravação e mantém o original.

## Análise estática

`lexer` → `LogicalLine` (continuação `_`, comentários, strings, datas, hex, labels); `parser` → símbolos, procedimentos (incluindo `Property Get/Let/Set`), blocos, referências, `Option Explicit/Base`; `analyzer` → diagnósticos VB001–VB013, folding, outline, completions, assinatura, hover, definição e referências. `analyzeProject` analisa cada módulo uma vez e cruza nomes do projecto para reduzir falsos positivos. `formatter` opera sobre linhas lógicas e é idempotente. Não há compilador: a aplicação distingue sempre edição, análise estática, compilação e execução.

Diagnósticos: VB001 blocos, VB002 procedimentos aninhados, VB003 duplicados de módulo, VB004 duplicados locais, VB005 não declarado em atribuição, VB006 local não usado, VB007 atribuição a constante, VB008 shadowing, VB009 string não terminada, VB010 falta `Option Explicit`, VB011 caractere inesperado, VB012 parâmetro duplicado (erro), VB013 código inacessível (aviso).

## Segurança

- `BrowserWindow`: `sandbox:true`, `contextIsolation:true`, `nodeIntegration:false`; `app.enableSandbox()` antes de `ready`.
- Preload expõe apenas `window.api` com métodos específicos; nenhum caminho arbitrário de `fs`.
- Todos os handlers IPC validam o remetente (`senderFrame`, origem) e tipos/limites; a navegação, novas janelas, webviews e permissões do Chromium são bloqueadas.
- CSP inclui `object-src 'none'`, `base-uri 'none'`, `form-action 'none'`, `frame-src 'none'`, `frame-ancestors 'none'` e `connect-src 'self' ws://localhost:* http://localhost:*`; IA passa pelo main, não pelo renderer. Em produção, `connect-src` localhost é uma limitação de defesa em profundidade.
- Chaves em `safeStorage` (prefixo `enc:`); sem cofre do sistema, ofuscação base64 com prefixo `raw:` e indicação honesta na UI.
- `baseUrl` só é aceite para `custom`, validado como `http(s)` sem credenciais; os restantes fornecedores recusam `baseUrl`. Limites de mensagens, contexto, resposta, concorrência e SSE.
- Quotas mensais, cache com SHA-1 da conversa e TTL de 24 h; erros degradam para mensagem, nunca bloqueiam o editor.
- Gemini usa cabeçalho `x-goog-api-key`; o URL não transporta segredos.

## Interface

- Monaco: linguagem VBA própria (Monarch), temas `vba-dark`/`vba-light`, providers locais para completion, signature, definition, references, hover, document symbols, folding, formatting e quick fix `VB010`.
- Estado: `useProject` (projecto, tabs, dirty, diagnósticos com debounce de 500 ms, persistência de tabs), `useSettings` (tema, preferências, chaves), `useAi` (streaming, histórico, acções).
- Layout: titlebar, activity bar, explorer, editor com tabs, painel de problemas, painel de IA, status bar com métricas reais de leitura, análise e gravação.
- Janela **Projecto**: estado do ficheiro, guardar/save as, exportação, fecho, lista de backups com data/tamanho e restauro confirmado. O restauro valida a cópia, cria backup do estado actual e usa a mesma escrita atómica.

## Testes

`tests/unit` cobre compressão/descompressão com limite, reader real, parser/analyzer (incluindo `Property`, `VB012`, `VB013`, `analyzeProject`), RibbonX, biblioteca e import/export. `tests/integration` escreve o fixture real e valida edição, criação, renomeação, eliminação, formulários, recusa de recriação, guardas de persistência e RibbonX. `tests/performance` mede leitura, análise, escrita e um módulo sintético de 5 000 linhas. Total actual: 48 testes automáticos em 9 ficheiros, mais um teste manual de Excel opt-in.
