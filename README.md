# VBA Code (vbacode)

Editor, analisador estático e ambiente de desenvolvimento para código **VBA** (Visual Basic for Applications), com leitura e escrita reais de projectos Office (`.xlsm`, `.xlsb`, `.xls`, `.xlam`, `.docm`, `.dotm`, `.pptm`, `.potm`), interface desktop Electron e uma camada de IA opcional que nunca expõe chaves ao frontend.

O projecto nasceu de um editor visual e foi reconstruído em torno de um motor próprio de **MS-OVBA**, análise estática local e um contrato IPC seguro. O núcleo é gratuito e utilizável profissionalmente; a IA é uma camada Premium opcional (BYOK nesta versão, com quotas e cache já implementados).

## O que está implementado

**Edição**

- Editor Monaco com destaque de sintaxe VBA, indentação automática, numeração de linhas, pesquisa/substituição nativas, múltiplos separadores, undo/redo e minimapa.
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

**Projectos VBA**

- Leitura de contentores ZIP/OOXML e OLE/CFB, com mapeamento de code pages (incluindo recuperação de UTF-8 mal declarado como cp1252).
- Escrita que preserva o resto do ficheiro: apenas o `vbaProject.bin` é re-empacotado e só os módulos alterados são reescritos.
- Criação, renomeação e **eliminação** de módulos, com actualização do `dir`, do `PROJECT`, do `PROJECTwm` e remoção do stream OLE. Formulários eliminados removem também o designer; a operação é recusada para módulos `document`/`ribbon`.
- Importação/exportação de `.bas`, `.cls` e `.frm` (o `.frm` importa o código; o designer binário `.frx` não é reconstruído e o utilizador é avisado).
- Backup automático antes de cada gravação (10 versões por projecto), com histórico e restauro na janela **Projecto**, escrita atómica (ficheiro temporário imprevisível + `rename`) e verificação pós-escrita por releitura integral, incluindo conteúdo **byte a byte** dos módulos não editados.
- Módulos alterados são gravados sem performance cache (`0xFFFFFFFF`), evitando que o VBE execute código compilado antigo.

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
- Windows, macOS ou Linux para o editor. A gravação de ficheiros Office não exige Office instalado.
- Para compilar/executar VBA continua a ser necessário o Microsoft Office/VBE; esta aplicação **edita e analisa**, não compila nem executa VBA.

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

Documentação detalhada: [HARDENING](docs/HARDENING.md), [AUDIT](docs/AUDIT.md), [ARCHITECTURE](docs/ARCHITECTURE.md), [AI](docs/AI.md), [RIBBON](docs/RIBBON.md), [COMMERCIAL](docs/COMMERCIAL.md), [MARKET](docs/MARKET.md), [ROADMAP](docs/ROADMAP.md).

## Limitações conhecidas

- Não compila nem executa VBA: a análise é estática e local. Qualquer funcionalidade de execução futura terá de passar pelo Office/VBE num ambiente Windows e ser apresentada como tal.
- RibbonX suporta actualmente separadores, grupos, botões, `toggleButton` e `editBox`. Menus, dropdowns, controlos dinâmicos e imagens personalizadas ainda não estão implementados.
- A exportação `.xlam` converte apenas livros `.xlsm`; `.xlsb` e `.xls` não são convertidos.
- O Ribbon foi validado em Excel `.xlsm` e no `.xlam` exportado (16.0 x86); Word e PowerPoint ainda não têm validação real nesta vaga.
- Formulários **importados** não preservam o designer binário (`.frx`): entra apenas o código. A eliminação remove o designer associado de forma intencional e consistente.
- Atalhos são os do Monaco/VBE; ainda não existe um editor gráfico de keybindings.
- O histórico de versões lista e restaura os backups automáticos; não faz diferenças entre versões nem restauro selectivo por módulo.
- A facturação/subscrição gerida por servidor não faz parte desta versão; o modo é BYOK com quota local, sem mecanismos de licenciamento apresentados como seguros.
- O fixture `tests/fixtures/sample.xlsm` é um livro real usado para validar o motor; contém dados de um projecto escolar e não deve ser redistribuído numa versão pública sem ser substituído por um livro sintético.

## Qualidade

Este repositório é validado por `npm run typecheck`, `npm run lint`, `npm test` (48 testes automáticos; o teste manual de Excel fica opt-in) e `npm run build`. Os testes de integração escrevem projectos reais e comparam o resultado com o motor de leitura; a compatibilidade OLE foi ainda verificada com `oletools`/`olevba` e com Microsoft Excel 16.0 em Windows. O RibbonX foi validado no Excel real e documentado em [RIBBON](docs/RIBBON.md). Métricas de referência e metodologia estão em [HARDENING](docs/HARDENING.md) e [AUDIT](docs/AUDIT.md).
