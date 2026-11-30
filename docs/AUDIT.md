# Auditoria técnica — estado original e intervenções

## Método

A auditoria foi feita sobre o repositório GitHub `ricardocamisa/vbacode`, com um único commit (`a9c3664 resolver issues`), e sobre um projecto VBA real de 10 módulos (`sample.xlsm`, 82 KB, 22 048 caracteres de código). Cada conclusão abaixo foi reproduzida com execução real: `tsc`, `eslint`, `npm run build`, leitura/escrita do contentor OLE, releitura e validação independente com `oletools`/`olevba`.

## Problemas encontrados (por prioridade)

### P0 — bloqueavam o produto

| #   | Problema                                                      | Causa                                                                                                                          | Impacto                                 | Solução aplicada                                                                                                                              |
| --- | ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Leitura de módulos produzia binário ilegível e perdia módulos | O reader antigo procurava o primeiro byte `0x01` e usava heurísticas; não seguia o índice `dir`                                | Código perdido, ficheiros inutilizáveis | Reader reescrito: ZIP/CFB, `dir` real, offsets por módulo, code page, fallback de contentor e recuperação de streams fora do índice           |
| 2   | Gravação podia corromper o projecto                           | Fallback CFB, `PROJECT` inserido no local errado, formulários tratados como código, recompressão total, índice dessincronizado | Perda de dados                          | Writer novo: reescreve só módulos alterados, actualiza `dir`/`PROJECT`, compressão MS-OVBA, escrita atómica, backup e verificação pós-escrita |
| 3   | `npm run build` falhava                                       | 5 erros TypeScript (imports/valores não usados, `excelCodeNames`, sessão de IA)                                                | Não era possível produzir a aplicação   | Corrigidos; `typecheck` e `build` passam                                                                                                      |
| 4   | Chaves de IA no `localStorage` e `fetch` no renderer          | Arquitectura insegura e CSP a bloquear `connect-src`                                                                           | Chave exposta e IA inoperacional        | Gateway no main, `safeStorage`, IPC tipado, CSP com `connect-src` local, chave fora do frontend                                               |
| 5   | `sandbox:false` e preload com `fs` arbitrário                 | Preload expunha leitura/escrita de qualquer caminho                                                                            | Superfície de ataque elevada            | `sandbox:true`, `contextIsolation:true`, `nodeIntegration:false`, preload com API mínima                                                      |

### P1 — funcionais e de fiabilidade

- Sem importação/exportação de `.bas/.cls/.frm`, sem formatação, sem renomear persistido, sem eliminação de módulos existentes, sem restauro de separadores.
- Diagnósticos reduzidos à contagem de `Sub`; sem símbolos, referências, assinatura, folding ou hover.
- Tabs e estado de sessão não persistiam; não havia aviso de alterações não guardadas.
- Formulários: não existe designer binário; a importação só de código tem de ser explicitamente comunicada.
- Cache/quotas de IA inexistentes; erros silenciosos e sem streaming.

### P2 — qualidade, higiene e desempenho

- 1 510 problemas de lint (346 erros/1 164 avisos), sobretudo 1 161 `prettier` e 310 `explicit-function-return-type` em componentes shadcn copiados.
- Cerca de 30 directórios de ferramentas de IA com uma cópia de `skills/shadcn` (≈3,8 MB) e uma pasta de exemplo descompactada com `vbaProject.bin` versionados.
- Parsing no thread principal, clones de documento por tecla, gravação integral de backups em `localStorage`.
- Bundle do renderer a carregar todas as linguagens do Monaco.

## Decisões de engenharia

- **Monaco** em vez de CodeMirror 6: já era usado, tem modelo de language services maduro (completion, signature, definition, references, symbols, folding, markers) e virtualização robusta; evitou reescrever toda a interacção e preservou a identidade.
- **Parser e análise próprios** em `src/core/vba/analysis`: offline, determinísticos, sem servidor de linguagem, com custo baixo e utilizáveis como base de IA e refactoring.
- **Motor OVBA próprio** em vez de bibliotecas opacas: o formato é documentado, os erros eram precisamente na leitura/escrita e a validação byte a byte é obrigatória para confiança.
- **Electron**: mantém o produto desktop e acesso directo a ficheiros; a integração futura com Office/VBE no Windows é viável sem mudar de stack.

## Evidência de validação

- Leitura do fixture: 10 módulos, code page 1252, ~14–89 ms (mediana 24–27 ms em execuções repetidas), sem perda de módulos.
- Roundtrip de escrita: edição de `Utils`, renomeação de `OutrasFuncoes`→`FuncoesExtra` e criação de `NovoUtil` produziu 11 módulos correctos; validação independente com `olevba` confirmou os 11.
- Eliminação: remoção de `modRedimensionar` produziu 9 módulos, sem stream nem declaração `PROJECT`, validado por `olevba`.
- Análise de 10 módulos: mediana 9–12 ms. Formatação idempotente em 6 módulos reais.
- Módulo sintético de 103 519 caracteres: análise 165 ms, formatação 50 ms, 0 diagnósticos falsos.
- Teste ponta-a-ponta por interface: abrir `.xlsm`, editar `Utils`, `Ctrl+S`; gravação 182 ms e `E2E_SAVE_MARKER` presente na releitura e no `olevba`.
- `npm run typecheck`, `npx eslint .` (0 erros) e `npm test` (16 testes) passam; build de produção conclui.

## Dados antes/depois

| Métrica                  | Antes                       | Depois                                    |
| ------------------------ | --------------------------- | ----------------------------------------- |
| Typecheck/build          | falhava (5 erros)           | passa                                     |
| ESLint                   | 1 510 problemas (346 erros) | 0 erros                                   |
| Leitura do projecto real | módulos em falta/binário    | 10/10, mediana ~27 ms                     |
| Escrita                  | risco de corrupção          | atómica + backup + verificação, 36–107 ms |
| Análise de 10 módulos    | não existia                 | ~9–12 ms                                  |
| Bundle renderer          | ~8,0 MB                     | ~5,7 MB (só API core do Monaco)           |

## Pendências assumidas

Compilação/execução VBA, designer de formulários, editor de atalhos, histórico visual de versões e facturação gerida por servidor não foram simulados. Estão descritos no roadmap e não são apresentados como concluídos.

## Fase 2 — hardening, compatibilidade e produção (30 de Novembro de 2026)

A segunda intervenção partiu do estado consolidado acima e foi executada no Windows com Microsoft Excel 16.0 x86. O objectivo foi provar integridade e segurança, não acrescentar funcionalidades por volume. O relatório completo, com comandos e resultados, está em [HARDENING](HARDENING.md); esta secção regista os achados que alteram a auditoria inicial.

### P0 — writer MS-OVBA: achados que invalidavam a confiança

| Achado                                                                                 | Evidência                                                                                          | Correção                                                                                                      |
| -------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `CFB.utils.cfb_del` corrompia a árvore CFB ao eliminar streams                         | O Excel abria o resultado com componentes em falta/erro; a estrutura deixava referências pendentes | `markDeleted` marca `type=0` em vez de `splice`; `deleteSubtree`/`moveSubtree`; `cfb_gc` antes de `CFB.write` |
| `PROJECTwm` não acompanhava criação/renomeação/eliminação                              | O componente existia no `dir` mas não na janela imediata do VBE                                    | Reconstrução de `PROJECTwm` (ANSI + UTF-16LE + terminador)                                                    |
| Formulários tinham designer storage fora de `VBA`                                      | Eliminar/renomear o código deixava o designer órfão                                                | Remoção/renomeação do storage e actualização de `VBFrame`                                                     |
| Eliminar e recriar o mesmo módulo na mesma gravação produzia componente com nome vazio | O Excel mostrava `:1`; o reader e o `dir` mostravam o nome esperado                                | Operação passou a ser **recusada** com `ProjectWriteError`; exige duas gravações                              |
| Prefixos CFB `\x01`/`\x03` não eram normalizados                                       | Entradas `\x01CompObj`/`\x03VBFrame` não resolviam de forma estável                                | `normalizeCfbPath` remove o prefixo por segmento                                                              |
| Eliminação de módulos `document`/`ribbon` podia destruir o projecto                    | Não havia guarda no writer                                                                         | Recusa explícita no writer, no hook e na UI                                                                   |

Validação independente com Excel real, uma instância por ficheiro, `AutomationSecurity=3`, sem macros:

- edição: 10 componentes;
- adição: 11, incluindo `FuncoesExtra`;
- eliminação: 9, sem `modRedimensionar`;
- renomeação: 10, `UtilsRenomeado`, sem `Utils`;
- eliminação de formulário: 9, sem `Login`;
- renomeação de formulário: 10, `LoginNovo` tipo 3, designer preservado.

Isto prova abertura e enumeração de componentes. **Não** prova compilação, execução de macros, form designer visual, gravação pelo Excel nem abertura do VBE.

### P0 — persistência e integridade

- Extensões suportadas, ficheiro regular, limite de 200 MB e mensagem clara para ficheiro inexistente.
- `saveProject` recusa caminho diferente do projecto activo; Save As exige a mesma extensão/container.
- Validação de módulos: nome 1–31, sem caracteres de controle/`/`/`\`, conteúdo e atributos string, `kind` permitido, 5 000 módulos, 64 MB de código, sem nomes finais duplicados, sem eliminação de `document`/`ribbon`.
- `verifyWrite` relê o projecto completo e compara code page, identidade, `workbookName`, contagem, nomes esperados, ausência dos eliminados, conteúdo dos escritos e **bytes de todos os módulos não editados**. O estado em memória nasce do resultado verificado.
- Escrita atómica com temporário imprevisível (`randomUUID`, `flag:'wx'`) e `rename`; o original não é substituído se a validação falhar. Backup antes da substituição; falha do backup gera aviso explícito.
- Exportação com sanitização de nomes, deduplicação e limites; importação apenas `.bas/.cls/.frm`, 100 ficheiros, 16 MB cada.
- Abertura por caminho só aceita entradas da lista de recentes; o diálogo continua a ser o caminho principal.

### P0 — segurança Electron

- `app.enableSandbox()`; `sandbox`, `contextIsolation`, sem `nodeIntegration`.
- Todos os handlers IPC validam `senderFrame` e a origem (`ELECTRON_RENDERER_URL` em dev, `file://.../out/renderer/index.html` em produção), além de tipos e limites.
- `will-navigate`/`will-redirect` comparam origem; `setWindowOpenHandler` só permite `http(s)` externo; `will-attach-webview` bloqueado.
- Permissões de câmara, microfone, notificações e restantes negadas por `setPermissionRequestHandler`/`setPermissionCheckHandler`.
- CSP com `object-src`, `base-uri`, `form-action`, `frame-src`, `frame-ancestors` em `'none'`; `connect-src` mantém localhost para HMR em desenvolvimento (limitação de defesa em profundidade em produção).
- Gateway de IA: `baseUrl` só para `custom`, URL `http(s)` sem credenciais embutidas; OpenAI/Gemini/Anthropic recusam `baseUrl`; limites de mensagens, contexto, resposta, concorrência e `requestId`; SSE com contador de bytes.
- Settings validados (tema, plano, provider, modelo, URL, temperatura, tokens, quota). `plan` e quota continuam locais e contornáveis; `raw:`/base64 é ofuscação, não cifra.

### P1 — analisador e testes

- `Public/Private Property Get/Let/Set` reconhecidos; `Private Type/Enum` com visibilidade correcta; `Dim` de módulo privado por omissão; `Declare PtrSafe` com nome correcto.
- `analyzeProject` analisa cada módulo uma vez com nomes cruzados do projecto, evitando falsos `VB005`; `VB012` parâmetros duplicados (erro); `VB013` código inacessível (aviso); contagens de uso por procedimento removem a regressão O(n×m).
- Suite final: **6 ficheiros, 32 testes, 32 passed**. Inclui roundtrip real, preservação byte a byte, adição/renomeação/eliminação, formulário, recusa de recriação, guardas de persistência e restauro de backup.
- `typecheck`, `lint` (0 erros), `npm test` e `npm run build` passam. Build main 106,12 kB, preload 3,35 kB, renderer 5 698,84 kB, CSS 126,88 kB, worker 540,94 kB.
- Métricas isoladas em Windows: leitura ~30 ms, análise de 10 módulos ~28 ms, escrita de um módulo ~137 ms; módulo de 103 519 caracteres ~260 ms de análise e ~126 ms de formatação. Numa suite paralela os valores sobem; as amostras isoladas são a referência.

### Limitações que permanecem

- Recriação/renomeação para o nome de um módulo eliminado na mesma gravação exige duas gravações.
- `verifyWrite` compara os módulos e a identidade, mas não valida `PROJECTwm`/CFB byte a byte nem todos os streams internos não modulares.
- A leitura carrega o contentor antes de validar o interior; o limite de 200 MB reduz, mas não elimina, pico de memória.
- Sem testes de compilação/execução VBA, macros, designer visual, gravação pelo Excel ou VBE.
- Sem empacotamento `build:win`/`build:unpack`; só build e lançamento directo do Electron.
- Sem backend de autenticação, subscrição, créditos ou facturação; a cache de IA guarda código em texto claro e as quotas são locais.
