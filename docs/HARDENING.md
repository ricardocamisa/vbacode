# Hardening, compatibilidade e preparação para produção

**Data:** 30 de Novembro de 2026  
**Âmbito:** segunda intervenção sobre o VBA Code Editor consolidado (Electron + React + Monaco + núcleo VBA próprio).  
**Princípio:** elevar fiabilidade, integridade e segurança sem substituir a arquitectura existente, sem simular compatibilidade e sem declarar como concluído o que não tem evidência.

## 1. Sumário executivo

A aplicação já tinha um motor MS-OVBA próprio e uma suite verde, mas a validação com Microsoft Excel real revelou que o writer ainda podia produzir ficheiros estruturalmente inválidos em operações de eliminação e renomeação. Esses defeitos foram corrigidos na origem, não escondidos na UI. O writer passou a marcar entradas CFB em vez de as remover da árvore, a reconstruir `PROJECTwm`, a tratar o designer de formulários e a recusar a operação que o VBE não consegue representar (eliminar e recriar o mesmo módulo na mesma gravação).

Em paralelo, a persistência passou a validar entradas e a verificar a gravação com comparação byte a byte dos módulos não editados; o Electron passou a negar remetentes IPC não confiáveis, permissões, navegação e webviews; a gateway de IA deixou de aceitar `baseUrl` arbitrário para fornecedores que não o `custom`; o analisador passou a reconhecer `Property Get/Let/Set`, visibilidade de tipos e dois diagnósticos novos.

O resultado verificável desta vaga foi **32/32 testes**; após a vaga RibbonX (§14) a suite passou a **48/48**. `typecheck`, `lint` (0 erros) e `build` continuam limpos; seis ficheiros produzidos pelo writer abriram no Excel 16.0 x86 com a contagem e os nomes de componentes esperados; e um conjunto de limitações está explicitamente documentado, incluindo as que dependem de Office/VBE e as que ainda não têm teste.

## 2. Estado de partida

- Repositório canónico consolidado no ramo `hardening`, no Windows local.
- Núcleo VBA independente de Electron/UI, com reader/writer MS-OVBA, parser, analyzer e formatter.
- UI com identidade preservada: verde `#34c78d`, fundo `#0a0e0c`, cantos de 6 px.
- Suite inicial desta fase: 16 testes; auditoria original em [AUDIT](AUDIT.md).
- Ferramentas: Node 22.23.2, npm 10.9.8, Microsoft Excel 16.0 x86, `AccessVBOM=1`.

## 3. P0 — integridade dos ficheiros

### 3.1 Achados e correções

| Achado                                                                                        | Porque era grave                                                           | Correção implementada                                                                                                          |
| --------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `CFB.utils.cfb_del` removia entradas com `splice`, deixando a árvore CFB inconsistente        | O Excel podia abrir o ficheiro com módulos em falta ou recusar componentes | `markDeleted` marca `type=0`; `deleteSubtree` trata a subárvore; `moveSubtree` para renomeações; `cfb_gc` antes de `CFB.write` |
| `PROJECTwm` não era actualizado                                                               | O código existia no `dir`, mas a janela imediata do VBE não o listava      | Reconstrução de `PROJECTwm`: nome ANSI + `0x00`, nome UTF-16LE + `0x0000`, terminador `0x0000`                                 |
| O designer de formulários ficava fora de `VBA`                                                | Eliminar o código deixava storage órfão; renomear criava inconsistência    | Eliminação/renomeação do storage do formulário e actualização de `VBFrame`                                                     |
| Eliminar e recriar o mesmo módulo na mesma gravação produzia componente com nome vazio (`:1`) | O ficheiro era aceite pelo writer mas inválido para o Excel                | Operação recusada com `ProjectWriteError`; a mensagem pede que a eliminação seja guardada primeiro                             |
| Prefixos CFB `\x01`/`\x03` não eram normalizados                                              | `\x01CompObj`/`\x03VBFrame` não resolviam de forma estável                 | `normalizeCfbPath` remove o primeiro caractere de cada segmento quando é `0x01`/`0x03`                                         |
| Eliminação de `document`/`ribbon` podia destruir o projecto                                   | Não havia guarda no writer                                                 | Recusa no writer, no hook e na UI                                                                                              |

### 3.2 Regras de resolução de caminhos

- `findPath`/`findEntry` ignoram entradas `type=0`.
- `findPath` só aceita `endsWith` quando existe **um único** candidato activo; correspondências ambíguas falham.
- Adições usam o caminho completo `Root Entry/VBA/<nome>`.
- `existingStreamNames` exclui entradas eliminadas.
- `touchedModules` conta também eliminações no caminho de pacote.
- `renameModule` actualiza `streamName`; o serviço usa o novo nome quando existe `renamedFrom`.

### 3.3 Persistência

`src/main/services/projects.ts` passou a aplicar:

- Extensões suportadas: `.xlsm`, `.xlam`, `.xlsb`, `.xls`, `.docm`, `.dotm`, `.pptm`, `.potm`; ficheiro regular; máximo 200 MB; mensagem clara para inexistente.
- `saveProject` recusa `request.path` diferente do projecto activo; Save As exige a mesma extensão/container.
- Validação de módulos: nome 1–31, sem caracteres de controle, `/` ou `\`, conteúdo/atributos string, `kind` permitido; máximo 5 000 módulos e 64 MB de código; sem nomes finais duplicados; eliminação de `document`/`ribbon` recusada.
- `verifyWrite` relê o projecto inteiro e compara code page, identidade, `project.name`, `workbookName`, contagem, nomes esperados, ausência dos eliminados, conteúdo dos escritos e **bytes de todos os módulos não editados**. O estado em memória é construído a partir do resultado verificado.
- Escrita atómica: temporário imprevisível (`randomUUID`, `flag:'wx'`), `rename`, cleanup em falha; o original não é alterado se a validação falhar.
- Backup antes da substituição; se `makeBackup` falhar, é emitido aviso explícito.
- Exportação com `basename`, remoção de caracteres inválidos, recusa de vazio/`.`/`..`, deduplicação com sufixo e limite de contagem.
- Importação apenas `.bas/.cls/.frm`, 100 ficheiros, 16 MB por ficheiro.
- `openProjectPath` só reabre caminhos da lista de recentes; o diálogo continua disponível.
- Histórico: `listBackups` devolve cópias do projecto activo; `restoreBackup` valida o caminho dentro da pasta gerida, valida o conteúdo com o reader, exige que o backup do estado actual seja criado com sucesso (caso contrário cancela o restauro) e usa a mesma escrita atómica.

### 3.4 Reader e descompressão

- Limite de 200 MB por ficheiro, 256 MB de contentor, 5 000 módulos e 64 MB de source total.
- Erros de `JSZip.loadAsync`/`CFB.read` convertidos em `ProjectReadError`.
- `ByteSink` com limite de saída (default 64 MB); uma “decompression bomb” falha antes de alocar.
- Teste específico para o limite de descompressão.

## 4. P0 — segurança Electron

| Área       | Estado implementado                                                                                           |
| ---------- | ------------------------------------------------------------------------------------------------------------- |
| Isolamento | `app.enableSandbox()`, `sandbox:true`, `contextIsolation:true`, `nodeIntegration:false`                       |
| Preload    | Apenas `window.api` tipado; sem `fs` arbitrário; sem `@electron-toolkit/preload`                              |
| IPC        | Todos os handlers validam `senderFrame`, `isDestroyed` e origem; tipos e limites por canal                    |
| Navegação  | `will-navigate`/`will-redirect` comparam origem, não prefixos                                                 |
| Janelas    | `setWindowOpenHandler` só permite `http(s)` externo; o resto é negado                                         |
| Webviews   | `will-attach-webview` bloqueado globalmente                                                                   |
| Permissões | `setPermissionRequestHandler` e `setPermissionCheckHandler` negam todas                                       |
| CSP        | `object-src`, `base-uri`, `form-action`, `frame-src`, `frame-ancestors` em `'none'`; `media-src 'self' blob:` |

**Limitação assumida:** a CSP mantém `connect-src 'self' ws://localhost:* http://localhost:*` para o HMR em desenvolvimento. Em produção isto é defesa em profundidade insuficiente; a próxima fase deve servir CSP por cabeçalho de sessão e remover localhost no build de produção.

## 5. P0/P1 — gateway de IA e settings

- `baseUrl` só é aceite para `custom`; OpenAI/Gemini/Anthropic recusam `baseUrl` não vazio. Isto impede que a chave seja enviada para um domínio arbitrário através de uma setting.
- URL `custom` validada como `http(s)`, sem credenciais embutidas (`user:pass@`).
- Limites: 100 mensagens, 4 MB por mensagem, 8 MB de contexto, 16 MB de resposta, 3 pedidos concorrentes; `requestId` repetido recusado; papéis apenas `user`/`assistant`.
- SSE com contador de bytes e buffer limitado.
- Settings validados: tema, plano, provider, modelo, `baseUrl`, temperatura 0–1, `maxTokens` 16–8192, quota 1000–10 000 000, cache boolean.
- `plan` e quota continuam locais e contornáveis; `raw:`/base64 é ofuscação, não cifra. Nenhum destes mecanismos é apresentado como segurança comercial.

## 6. P1 — motor de análise

- `Public/Private Property Get/Let/Set`: nome em `head[2]`, modo em `head[1]`; antes `Property Get` não era reconhecido como procedimento.
- `Private Type`/`Private Enum` com visibilidade correcta.
- `Dim` ao nível do módulo passa a privado por omissão; `Public`/`Global` continuam públicos; `Const` idempotente.
- `Declare PtrSafe` escolhe o identifier após `Sub/Function` em vez de `PtrSafe`.
- `analyzeProject(modules)` faz parse uma vez por módulo, constrói índice de nomes do projecto e analisa com nomes cruzados, evitando `VB005` falsos quando o nome existe noutro módulo.
- `VB012` parâmetros duplicados (erro); `VB013` código inacessível após `Exit Sub/Function/Property` ou `End`, com reset em labels (aviso).
- `usesInProcedure` passou a usar contagens pré-calculadas por procedimento.
- `useProject` usa `analyzeProject` no debounce de 500 ms; `monaco.analyzeModel` continua module-local e não está actualmente chamado.

## 7. Testes e evidências

### 7.1 Suite

```
Test Files  6 passed (6)
Tests       32 passed (32)
```

| Ficheiro                                     | Testes | Cobertura                                                                                                               |
| -------------------------------------------- | -----: | ----------------------------------------------------------------------------------------------------------------------- |
| `tests/unit/ovba.test.ts`                    |      4 | compressão/descompressão, limites, reader real                                                                          |
| `tests/unit/analysis.test.ts`                |      8 | Property, visibilidade, `VB012`, `VB013`, `analyzeProject`                                                              |
| `tests/unit/project.test.ts`                 |      4 | modelo, import/export                                                                                                   |
| `tests/integration/writer.test.ts`           |      8 | preservação, add+rename, delete, recusa de recriação, rename CFB/`PROJECTwm`, form delete/rename, documento             |
| `tests/integration/projects-service.test.ts` |      6 | abertura/gravação atómica, caminho arbitrário, Save As inválido, nome inválido, path traversal, listar/restaurar backup |
| `tests/performance/core.bench.test.ts`       |      2 | leitura/análise/escrita e módulo de 103 519 caracteres                                                                  |

### 7.2 Comandos

```bash
npm run typecheck   # passou
npm run lint        # passou, 0 erros
npm test            # 32/32
npm run build       # passou
```

Build de produção:

| Artefacto              |     Tamanho |
| ---------------------- | ----------: |
| `out/main/index.js`    |   106,31 kB |
| `out/preload/index.js` |     3,35 kB |
| renderer JS            | 5 698,84 kB |
| CSS                    |   126,88 kB |
| worker                 |   540,94 kB |

O renderer continua grande porque inclui Monaco e os providers; é um risco de arranque, não um erro de correcção.

Arranque do Electron compilado (`electron.exe out/main/index.js`): processo vivo, janela `VBA Code — VBA Code`, `Responding=True`, sem erro em stderr; terminado após a verificação. Isto valida o arranque, não a interacção completa. A janela **Projecto** com histórico de backups foi adicionada, mas o fluxo visual não tem teste E2E automatizado nesta fase.

### 7.3 Compatibilidade com Excel real

Método: uma instância por ficheiro, `AutomationSecurity=3`, `Visible=false`, `DisplayAlerts=false`, `Workbooks.Open(path)` com um argumento, `Close(false)`, `Quit`. Não foram executadas macros.

| Ficheiro                   | Componentes | Evidência                               |
| -------------------------- | ----------: | --------------------------------------- |
| `vbacode-edit.xlsm`        |          10 | edição de módulo existente              |
| `vbacode-add.xlsm`         |          11 | inclui `FuncoesExtra`                   |
| `vbacode-delete.xlsm`      |           9 | sem `modRedimensionar`                  |
| `vbacode-rename.xlsm`      |          10 | `UtilsRenomeado`, sem `Utils`           |
| `vbacode-form-delete.xlsm` |           9 | sem `Login`                             |
| `vbacode-form-rename.xlsm` |          10 | `LoginNovo` tipo 3, designer preservado |

O cenário “eliminar e recriar o mesmo módulo na mesma gravação” mostrou `:1` no Excel. Depois da alteração, o writer recusa a operação e não produz ficheiro; não há evidência de que este fluxo seja suportado numa única gravação.

**O que esta validação prova:** o Excel abre os ficheiros e enumera os componentes esperados.  
**O que não prova:** compilação VBA, execução de macros, designer visual, gravação pelo Excel, abertura do VBE, preservação de referências ou comportamento de add-ins em produção.

### 7.4 Desempenho

Amostras isoladas em Windows (benchmark executado sozinho):

| Operação                          | Mediana |
| --------------------------------- | ------: |
| Leitura do projecto de 10 módulos |  ~30 ms |
| Análise dos 10 módulos            |  ~28 ms |
| Escrita de um módulo              | ~137 ms |
| Análise de 103 519 caracteres     | ~260 ms |
| Formatação de 103 519 caracteres  | ~126 ms |

Numa execução da suite completa em paralelo, os valores sobem e variam com a contenção de CPU (observado nesta fase: leitura 100–142 ms, análise 53–91 ms, escrita 193–323 ms; módulo grande 853–1 033 ms de análise e 209–715 ms de formatação). As amostras isoladas são a referência de latência; a suite paralela mede contenção, não utilização real.

## 8. Arquitectura resultante

```
Renderer (React + Monaco)
  │  window.api tipado (src/shared/api.ts)
Preload mínimo (contextBridge, sem fs)
  │  IPC invoke/send com validação de remetente
Main (Electron, sandbox global)
  ├── projects.ts   abrir/salvar, backups e restauro, import/export, verificação
  ├── settings.ts   preferências validadas, chaves, quota
  └── ai.ts         gateway, SSE, cache, limites, fornecedores
  │
Core VBA (sem Electron, sem UI)
  ├── model.ts / project.ts
  ├── ovba/ reader, writer (markDeleted/GC), dir, codepage, compress, decompress
  └── analysis/ lexer, parser, analyzer (analyzeProject), formatter, builtins
```

O núcleo continua utilizável offline. A IA é uma camada opcional; nenhuma funcionalidade de edição, análise ou gravação depende dela.

## 9. Modelo comercial — análise e preparação

A separação proposta está detalhada em [COMMERCIAL](COMMERCIAL.md). Resumo:

- **Núcleo gratuito:** editor, projectos/módulos, syntax highlighting, autocomplete básico, formatação, análise estática, importação/exportação.
- **Premium:** explicação, geração/correcção, optimização, refactoring assistido, documentação automática, geração de testes e assistente VBA.
- **Backend futuro:** identidade, subscrição, créditos e medição no servidor. A quota local actual é orçamento de UX, não barreira de licenciamento. Não foi implementado pagamento fictício nem “licenciamento” contornável apresentado como segurança.

## 10. Limitações e riscos pendentes

1. **Recriação na mesma gravação** exige duas gravações; está recusada, mas a UI deve explicar o passo em vez de apenas falhar.
2. **`verifyWrite`** compara módulos e identidade; não inspecciona explicitamente bytes de `PROJECTwm`/CFB nem todos os streams internos não modulares. Um stream perdido sem afectar a lista de módulos pode não ser detectado.
3. **Save As** valida extensão, mas não inspecciona o container de destino antes de gravar.
4. **Leitura** carrega o contentor antes de validar o interior; o limite de 200 MB reduz, mas não elimina, picos de memória.
5. **Ficheiros protegidos/malformados** têm erro genérico; não há testes com ficheiros Office reais grandes, protegidos ou truncados.
6. **Sem validação VBA real:** não há compilação, execução de macros, designer visual, gravação pelo Excel ou abertura do VBE.
7. **Sem empacotamento** `build:win`/`build:unpack`; só build e lançamento directo do Electron.
8. **CSP** mantém localhost em `connect-src`; falta cabeçalho de sessão em produção.
9. **IPC** tem validação, mas os testes de regressão de segurança usam Electron mockado; não há teste de IPC real nem UI.
10. **Sessão:** tabs são persistidas, mas alterações não guardadas não são recuperadas após crash.
11. **Backups:** histórico lista e restaura o ficheiro inteiro; não há diferenças por módulo nem retenção configurável.
12. **IA:** cache em texto claro, quota local, sem backend de autenticação/subscrição/créditos/facturação.
13. **Analisador:** resolução de tipos/membros e referências entre módulos é limitada; não há análise completa de dependências, símbolos de classes/formulários ou parâmetros de tipos definidos pelo utilizador.
14. **Acessibilidade e atalhos:** sem editor gráfico de keybindings nem auditoria formal de contraste/teclado.

## 11. Instalação e execução

```bash
npm install --ignore-scripts --no-audit --no-fund
npm run dev
npm run typecheck
npm run lint
npm test
npm run build
npm start
```

Requisitos: Node 20+; Windows/macOS/Linux para editar. Office só é necessário para compilar/executar VBA, não para ler/escrever contentores.

Validação reproduzível com Excel (Windows, Excel x86, `AccessVBOM=1`), sem macros:

1. Produzir os ficheiros de teste no `%TEMP%` com os testes de integração ou com o writer.
2. Abrir cada ficheiro numa instância isolada (`AutomationSecurity=3`, `Visible=false`, `DisplayAlerts=false`).
3. Enumerar `VBProject.VBComponents` e comparar nome/tipo/contagem com a matriz da secção 7.3.
4. Fechar com `Close(false)` e `Quit`; nunca guardar pelo Excel.
5. Registar a contagem e os nomes; uma divergência é falha de compatibilidade, não “cache do Excel”.

## 12. Recomendações para a próxima versão

1. Servir CSP por cabeçalho de sessão e remover `localhost` do build de produção.
2. Adicionar testes de regressão de IPC/permissões e um E2E Electron (Playwright) para abrir, editar, guardar e restaurar backup.
3. Cobrir ficheiros reais grandes, protegidos, truncados e com formulários complexos; medir memória, não só tempo.
4. Implementar recuperação de sessão de alterações não guardadas (journal local cifrado ou recuperação explícita).
5. Melhorar `verifyWrite` para comparar `PROJECTwm` e streams internos não modulares.
6. Explicar na UI o fluxo de duas gravações para recriação de módulo eliminado.
7. Empacotar `build:win` e validar assinatura/instalação; medir arranque e primeira gravação num PC sem cache quente.
8. Backend de identidade/subscrição/créditos com medição no servidor; nunca tratar quota local como licença.
9. Resolução de símbolos/tipos entre módulos e análise de dependências com diagnósticos conservadores.
10. Auditoria de acessibilidade e editor de atalhos.

## 13. Critérios de aceitação desta fase

| Critério                                | Resultado                                                                 |
| --------------------------------------- | ------------------------------------------------------------------------- |
| Build passa                             | ✅ `npm run build`                                                        |
| TypeScript passa                        | ✅ `npm run typecheck`                                                    |
| Lint sem erros                          | ✅ `npm run lint`                                                         |
| Testes passam                           | ✅ 32/32                                                                  |
| Funcionalidades existentes operacionais | ✅ suite e arranque Electron; interacção completa não automatizada        |
| Segurança Electron verificada           | ✅ configuração e validação de remetente; falta teste IPC real            |
| Integridade de ficheiros testada        | ✅ roundtrip, preservação, Excel real em 6 cenários; limites documentados |
| Desempenho medido                       | ✅ amostras isoladas e suite                                              |
| Limitações documentadas                 | ✅ secção 10 e [AUDIT](AUDIT.md)                                          |

## 14. Extensão pós-hardening: RibbonX e biblioteca (30/11/2026)

Esta secção não substitui os critérios acima: acrescenta a vaga de paridade
RibbonX executada depois do relatório inicial.

- `src/core/vba/ribbon.ts` — modelo, parser conservador, builder e callbacks.
- `src/core/vba/ovba/writer.ts` — parte `customUI.xml` + relação OPC.
- `src/main/services/projects.ts` — validação, escrita e verificação.
- `src/renderer/src/components/RibbonDesigner.tsx` e `LibraryPanel.tsx`.
- `src/core/vba/library.ts` — 8 snippets e 4 templates offline.
- `src/core/vba/ovba/addin.ts` — conversão `.xlsm` → `.xlam` por tipo de
  conteúdo, com verificação e exportação atómica.

Resultado: **48 testes** automáticos, typecheck/lint/build limpos. O teste
manual `tests/manual/ribbon-excel.test.ts` (opt-in) gerou um `.xlsm` aberto no
Excel 16.0; o separador **VBA Code** e os botões do grupo **Automação**
apareceram. O `.xlam` exportado abriu como suplemento (`IsAddin=True`) com o
mesmo separador. A primeira tentativa falhou porque a relação usava um `Target`
absoluto; a correção foi validada no Excel e ficou coberta por teste de
integração. Detalhes em [RIBBON](RIBBON.md).

Limites que continuam abertos: menus/dropdowns/controlos dinâmicos, imagens
personalizadas, validação XSD, conversão `.xlam` a partir de `.xlsb`/`.xls`,
Word/PowerPoint e teste E2E do designer.
