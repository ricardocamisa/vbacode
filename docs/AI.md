# Camada de IA

## Princípios

- A IA é **opcional** e independente: o editor, a análise e a gravação funcionam sem rede.
- A chave nunca existe no renderer; todas as chamadas partem do processo principal.
- Cada fornecedor é um adaptador; adicionar um novo não obriga a reconstruir a UI.
- O modo actual é BYOK (Bring Your Own Key). Quotas, consumo e cache preparam a futura subscrição gerida.

## Fornecedores suportados

| id          | Endpoint                                           | Autenticação            | Notas                                    |
| ----------- | -------------------------------------------------- | ----------------------- | ---------------------------------------- |
| `openai`    | `https://api.openai.com/v1/chat/completions`       | `Authorization: Bearer` | SSE com `stream_options.include_usage`   |
| `gemini`    | `.../models/{model}:streamGenerateContent?alt=sse` | `x-goog-api-key`        | Chave nunca no URL                       |
| `anthropic` | `https://api.anthropic.com/v1/messages`            | `x-api-key` + versão    | Mensagens sem `system`; sistema separado |
| `custom`    | `{baseUrl}/chat/completions`                       | Bearer                  | Qualquer endpoint compatível OpenAI      |

## Fluxo

1. Renderer envia `AiChatRequest` (prompt, acção, contexto, histórico recente) por IPC.
2. Main valida remetente, chave, quota e limites; devolve `accepted` imediatamente e inicia o pedido.
3. Fragmentos são enviados por `ai:chunk` com `requestId`; o renderer só aceita o pedido activo.
4. Cancelamento aborta o `AbortController`.
5. No fim, tokens são estimados/contabilizados, a cache é actualizada e o estado é devolvido.

## Limites técnicos da gateway

- 100 mensagens por pedido, 4 MB por mensagem, 8 MB de contexto total e 16 MB de resposta.
- Máximo de 3 pedidos concorrentes; `requestId` repetido é recusado; papéis apenas `user`/`assistant`.
- `baseUrl` só existe para `custom`; é validado como `http(s)` e não pode conter credenciais embutidas. OpenAI, Gemini e Anthropic recusam `baseUrl`, impedindo que a chave seja enviada para um domínio arbitrário.
- SSE tem contador de bytes e buffer limitado; uma resposta anómala é cortada sem bloquear o editor.
- Gemini usa `x-goog-api-key`; nenhuma chave aparece no URL.

## Quotas e custos

- Quota mensal configurável em tokens (`monthlyQuotaTokens`, `usedTokens`, `quotaMonth`).
- Antes do pedido, a quota é verificada; depois, o consumo real (ou estimado) é somado.
- Cache: chave SHA-1 de fornecedor+modelo+mensagens, TTL 24 h, limite 120 entradas, persistida em `ai-cache.json`. **O cache guarda código em texto claro** no perfil do utilizador; deve ser limpo em partilha de máquina.
- O painel mostra o fornecedor/modelo e o estado da quota; erros de rede são apresentados sem bloquear a edição.

## Configuração

Preferências → Inteligência Artificial:

- **Fornecedor**: OpenAI, Gemini, Anthropic ou Custom.
- **Modelo**: identificador exacto do fornecedor.
- **Base URL**: apenas necessário para `custom` (ou proxy compatível).
- **Chave**: guardada com `safeStorage`; o estado do cofre é mostrado.
- **Temperatura / maxTokens / quota / cache**: ajustáveis.

## Limites

- Não há execução de código nem validação de compilação pela IA; o system prompt proíbe afirmar que o código foi compilado/executado.
- A facturação gerida, créditos comprados e licenças por equipa pertencem à fase seguinte; a interface actual não simula essas funcionalidades.
- O histórico enviado é limitado às mensagens recentes para controlar custos.
- `plan`, `monthlyQuotaTokens` e consumo são estado local: servem para orçamento e UX, **não** são uma barreira comercial. Só um backend com identidade e medição no servidor pode impor limites de forma credível.
- O fallback `raw:` é base64 (ofuscação), não cifra. Em sistemas sem cofre, a UI declara essa limitação.
