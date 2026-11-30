# Modelo comercial e arquitectura de backend

**Estado:** proposta técnica. Nada nesta página foi implementado como cobrança real. A aplicação actual é BYOK, com quota local; essa quota é um orçamento de utilização, não uma licença.

## 1. Princípio de separação

O editor é local e utilizável sem conta. A IA Premium é um serviço remoto medido. O corte não pode estar no renderer nem depender de uma flag local: qualquer limite comercialmente relevante é aplicado no servidor que detém a chave do fornecedor.

| Capacidade                               | Núcleo gratuito | Premium |
| ---------------------------------------- | --------------- | ------- |
| Editor Monaco, tabs, temas               | ✅              | ✅      |
| Gestão de projectos e módulos            | ✅              | ✅      |
| Syntax highlighting, autocomplete básico | ✅              | ✅      |
| Formatação                               | ✅              | ✅      |
| Análise estática e diagnósticos          | ✅              | ✅      |
| Importação/exportação, backups/restauro  | ✅              | ✅      |
| Explicação de código                     | ❌              | ✅      |
| Geração e correcção de código            | ❌              | ✅      |
| Optimização                              | ❌              | ✅      |
| Refactoring assistido                    | ❌              | ✅      |
| Documentação automática                  | ❌              | ✅      |
| Geração de testes                        | ❌              | ✅      |
| Assistente VBA multi-turno               | ❌              | ✅      |

O núcleo gratuito não deve ficar dependente de rede. A análise estática, a integridade e a gravação continuam a funcionar em modo avião.

## 2. Arquitectura proposta

```
Electron main
  ├── AuthClient (PKCE, tokens em safeStorage)
  ├── EntitlementCache (assinar, TTL curto, apenas UX)
  └── AiProxyClient (sem chave de fornecedor)
        │ HTTPS
API / BFF
  ├── Identity        OIDC, sessão, dispositivos
  ├── Billing         subscrição, estado, portal, webhooks
  ├── Entitlements    plano efectivo + limites
  ├── Credits         ledger imutável, saldo, reservas
  ├── Usage           medição por pedido/modelo/tokens
  └── AiGateway       roteamento, prompt, SSE, quotas, auditoria
        │
Fornecedores de IA (chaves apenas no servidor)
```

O cliente nunca recebe chaves de fornecedores no modo gerido. No modo BYOK actual, a chave fica no `safeStorage` local e o pedido parte do main; isso é uma modalidade distinta e deve ser apresentada como tal.

## 3. Identidade e sessões

- OIDC Authorization Code + PKCE no browser do sistema; callback por deep link/loopback efémero.
- Access token curto (10–15 min) e refresh token rotativo, vinculado a dispositivo; revogação por dispositivo.
- Tokens guardados em `safeStorage`; nunca em `localStorage`, logs ou telemetria.
- Conta obrigatória apenas para Premium; o núcleo permanece utilizável sem login.
- E-mail de recuperação, verificação e gestão de dispositivos no portal.

## 4. Planos, subscrição e créditos

- `free`, `pro`, `team`; preços e moedas geridos no provedor de pagamento, não codificados no cliente.
- Estado efectivo: `active`, `trialing`, `past_due`, `canceled`, `paused`. Apenas `active`/`trialing` com saldo permitem IA.
- Créditos: ledger append-only (`grant`, `reserve`, `consume`, `refund`, `expire`), saldo derivado; nunca um contador editável no cliente.
- Reserva antes do pedido e liquidação após resposta; falha/cancelamento devolve o não consumido.
- Renovação mensal idempotente por `period_id`; bónus com expiração explícita.
- Equipas: assentos, papéis (`owner`, `admin`, `member`), limites por conta e por organização.

## 5. Medição e controlo de utilização

Cada pedido tem `request_id` idempotente. O servidor:

1. autentica e resolve o plano efectivo;
2. verifica saldo e limites (por minuto, dia, mês, concorrência);
3. reserva créditos estimados;
4. chama o fornecedor e mede tokens reais;
5. liquida e grava `usage_event` com modelo, tokens de entrada/saída, latência, custo e resultado;
6. devolve SSE; erros são classificados sem expor detalhes internos.

Limites mínimos: pedidos/minuto por conta e por IP, concorrência por conta, tamanho de contexto, tokens de saída, orçamento mensal. Limites são aplicados no servidor; o cliente só mostra o estado.

## 6. Contrato HTTP inicial

| Método | Rota                  | Função                                       |
| ------ | --------------------- | -------------------------------------------- |
| `GET`  | `/v1/me`              | identidade, dispositivos, organização        |
| `GET`  | `/v1/entitlements`    | plano efectivo, limites, features, expiração |
| `POST` | `/v1/auth/refresh`    | rotação de refresh token                     |
| `POST` | `/v1/auth/logout`     | revogação do dispositivo                     |
| `GET`  | `/v1/billing/portal`  | sessão do portal do provedor                 |
| `POST` | `/v1/billing/webhook` | eventos assinados do provedor                |
| `GET`  | `/v1/credits`         | saldo e movimentos (paginado)                |
| `POST` | `/v1/ai/chat`         | pedido SSE com `request_id`                  |
| `POST` | `/v1/ai/cancel`       | cancelamento por `request_id`                |
| `GET`  | `/v1/usage`           | agregação por período/modelo                 |

`/v1/ai/chat` devolve `text/event-stream`; o pedido inclui acção, módulo, diagnóstico e histórico limitado. O servidor aplica o system prompt e remove campos não permitidos.

## 7. Modelo de dados mínimo

- `accounts(id, email, status, created_at)`
- `organizations(id, name, plan_id, seats)`
- `memberships(account_id, org_id, role)`
- `devices(id, account_id, public_key, last_seen, revoked_at)`
- `subscriptions(id, account_id, org_id, provider, provider_ref, status, period_start, period_end)`
- `plans(id, code, features_json, monthly_credits)`
- `credit_ledger(id, account_id, kind, amount, period_id, request_id, created_at)`
- `usage_events(id, account_id, request_id, model, input_tokens, output_tokens, cost, latency_ms, status)`
- `entitlement_snapshots(account_id, payload, signature, expires_at)`

O ledger é imutável; correcções são novos lançamentos. Webhooks são verificados por assinatura, com tolerância temporal e idempotência por evento.

## 8. Segurança e privacidade

- Chaves de fornecedores apenas no servidor; rotação e segredo por ambiente.
- Segmentação por tenant; autorização no servidor, nunca apenas no JWT.
- Limites de taxa por conta/IP/dispositivo; bloqueio progressivo e alertas.
- Logs sem código-fonte por omissão; retenção configurável; opção de não reter prompts.
- Cifra em trânsito e em repouso; gestão de segredos por cofre.
- RGPD: base legal, exportação/eliminação, sub-processadores, retenção e DPA.
- Nenhum mecanismo de “licença” no cliente é apresentado como segurança: o cliente pode ser decompilado.

## 9. Modo offline e falha do serviço

- O editor e o núcleo gratuito nunca bloqueiam por falta de rede.
- `EntitlementCache` assinado, TTL curto (por exemplo 24 h), serve para UX e para evitar pedidos repetidos; o servidor revalida em cada pedido de IA.
- Se o serviço de IA falhar, a UI explica e mantém a edição; não simula respostas.
- Se a subscrição expirar, o núcleo continua; a IA é desactivada com mensagem clara e caminho para regularizar.

## 10. Migração a partir do estado actual

1. Manter BYOK como opção avançada e o modo gerido como predefinição Premium.
2. Introduzir `Entitlement` no main e feature flags apenas para esconder UI; a decisão real fica no servidor.
3. Substituir a quota local por `GET /v1/entitlements` e `POST /v1/ai/chat`.
4. Medir custo real por modelo antes de fixar preços; não usar estimativas como facturação.
5. Lançar com um provedor de pagamento real e portal; nunca implementar “pagamentos” fictícios.

## 11. Critérios para considerar o modelo pronto

- Cobrança real reconciliada por webhook e idempotência.
- Limites aplicados no servidor e testados com abuso (rajadas, repetição, tokens roubados).
- Isolamento entre contas/organizações comprovado por testes.
- Exportação/eliminação de dados e retenção documentadas.
- Nenhuma chave de fornecedor no cliente no modo gerido.
- Núcleo gratuito utilizado sem conta e sem rede.
