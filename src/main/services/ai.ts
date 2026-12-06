/**
 * AI gateway (main process only).
 *
 * The renderer never sees an API key: it sends a prompt over IPC and receives
 * streamed text back. Providers are pluggable and every failure degrades to a
 * normal error message, leaving the offline editor fully usable.
 */

import { createHash } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { app } from 'electron'
import type {
  AiChatMessage,
  AiChatRequest,
  AiInlineRequest,
  AiInlineResult,
  AiProviderId
} from '../../shared/api'
import { aiSettings, consumeTokens, getApiKey, quotaExceeded, usedTokens } from './settings'

interface CacheEntry {
  key: string
  text: string
  createdAt: number
}

const CACHE_TTL_MS = 24 * 60 * 60 * 1000
const CACHE_LIMIT = 120
const MAX_MESSAGES = 100
const MAX_MESSAGE_CHARS = 4 * 1024 * 1024
const MAX_CONTEXT_CHARS = 8 * 1024 * 1024
const MAX_RESPONSE_BYTES = 16 * 1024 * 1024
const MAX_CONCURRENT_REQUESTS = 3
const controllers = new Map<string, AbortController>()
const memoryCache = new Map<string, CacheEntry>()

function normalizeCustomBaseUrl(value: string): string {
  const raw = value.trim().replace(/\/+$/, '')
  if (!raw) throw new Error('Endpoint personalizado sem URL.')
  let url: URL
  try {
    url = new URL(raw)
  } catch {
    throw new Error('Endpoint personalizado inválido. Use http:// ou https://.')
  }
  if (!['http:', 'https:'].includes(url.protocol)) {
    throw new Error('Endpoint personalizado deve usar http:// ou https://.')
  }
  if (url.username || url.password) {
    throw new Error('Endpoint personalizado não pode incluir credenciais no URL.')
  }
  return url.toString().replace(/\/+$/, '')
}

function validateRequestMessages(request: AiChatRequest): void {
  if (request.messages.length > MAX_MESSAGES) {
    throw new Error(`Demasiadas mensagens no pedido (limite ${MAX_MESSAGES}).`)
  }
  let total = 0
  for (const message of request.messages) {
    if (message.role !== 'user' && message.role !== 'assistant') {
      throw new Error('Papel de mensagem inválido; apenas user/assistant são aceites.')
    }
    if (typeof message.content !== 'string' || message.content.length > MAX_MESSAGE_CHARS) {
      throw new Error('Mensagem demasiado grande.')
    }
    total += message.content.length
  }
  if (typeof request.context === 'string') total += request.context.length
  if (total > MAX_CONTEXT_CHARS) throw new Error('Contexto do pedido excede o limite de 8 MB.')
}

function cachePath(): string {
  return join(app.getPath('userData'), 'ai-cache.json')
}

function loadCache(): void {
  if (memoryCache.size > 0) return
  try {
    if (!existsSync(cachePath())) return
    const entries = JSON.parse(readFileSync(cachePath(), 'utf8')) as CacheEntry[]
    for (const entry of entries) memoryCache.set(entry.key, entry)
  } catch {
    // A corrupt cache must never block AI usage.
  }
}

function persistCache(): void {
  try {
    const entries = Array.from(memoryCache.values())
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, CACHE_LIMIT)
    writeFileSync(cachePath(), JSON.stringify(entries, null, 2), 'utf8')
  } catch {
    // Cache persistence is best effort.
  }
}

function cacheKey(provider: string, model: string, messages: AiChatMessage[]): string {
  return createHash('sha1')
    .update(`${provider}|${model}|${messages.map((m) => `${m.role}:${m.content}`).join('\u0000')}`)
    .digest('hex')
}

function lookupCache(key: string): string | null {
  loadCache()
  const entry = memoryCache.get(key)
  if (!entry) return null
  if (Date.now() - entry.createdAt > CACHE_TTL_MS) {
    memoryCache.delete(key)
    return null
  }
  return entry.text
}

function storeCache(key: string, text: string): void {
  if (!text.trim()) return
  memoryCache.set(key, { key, text, createdAt: Date.now() })
  if (memoryCache.size > CACHE_LIMIT) {
    const oldest = Array.from(memoryCache.values()).sort((a, b) => a.createdAt - b.createdAt)[0]
    if (oldest) memoryCache.delete(oldest.key)
  }
  persistCache()
}

export function clearCache(): number {
  const count = memoryCache.size
  memoryCache.clear()
  try {
    writeFileSync(cachePath(), '[]', 'utf8')
  } catch {
    // ignore
  }
  return count
}

export function cancel(requestId: string): boolean {
  const controller = controllers.get(requestId)
  if (!controller) return false
  controller.abort()
  controllers.delete(requestId)
  return true
}

const SYSTEM_PROMPT = `És um engenheiro especialista em Visual Basic for Applications (VBA) e no modelo de objectos do Microsoft Office (Excel, Access, Word, Outlook).

Regras absolutas:
1. Só afirmas que o código compila ou executa se isso tiver sido realmente verificado. Por omissão, descreve o código como "código proposto" e indica que não foi executado.
2. Distingue sempre edição, análise estática, compilação e execução.
3. Escreve código VBA correcto, com Option Explicit, tipos explícitos, tratamento de erros (On Error GoTo) e libertação de objectos (Set x = Nothing).
4. Não inventes APIs, membros ou constantes que não existam. Se não tiveres a certeza de um membro, diz isso e sugere verificar no editor de VBA.
5. Responde em português (pt-PT), de forma concisa e técnica, salvo se o utilizador escrever noutra língua.
6. Quando devolves código, usa um único bloco com a etiqueta vba e código completo e executável, não fragmentos com "...".
7. Explica o que mudaste e os riscos ou limitações relevantes.`

const INLINE_SYSTEM_PROMPT = `És um motor de autocomplete para código VBA. Recebes o código antes e depois do cursor.

Regras absolutas:
1. Devolve APENAS os caracteres exactos a inserir na posição do cursor. Sem explicações, sem saudações, sem comentários e sem blocos Markdown.
2. Não repitas o código que já está antes do cursor.
3. Se não tiveres confiança suficiente, devolve uma resposta vazia.
4. No máximo duas linhas. Preserva a indentação da linha actual.
5. Não inventes membros, APIs ou nomes que não apareçam no contexto.
6. Escreve em VBA válido e não envolvas a resposta em cercas de código.`

export interface ChatContext {
  settings: ReturnType<typeof aiSettings>
  provider: AiProviderId
  model: string
  baseUrl: string
  key: string
  messages: AiChatMessage[]
}

export function prepare(request: AiChatRequest, systemPrompt = SYSTEM_PROMPT): ChatContext {
  validateRequestMessages(request)
  const settings = aiSettings()
  const provider = settings.provider
  const key = getApiKey(provider)
  if (!key) {
    throw new Error(
      `Nenhuma chave API configurada para ${provider}. Abra as Preferências → Inteligência Artificial e adicione a sua chave.`
    )
  }
  if (quotaExceeded()) {
    throw new Error(
      'Limite mensal de tokens atingido. Ajuste a quota nas Preferências ou aguarde o próximo mês.'
    )
  }
  if (provider !== 'custom' && settings.baseUrl.trim()) {
    throw new Error(
      'A URL base só pode ser usada com o fornecedor "Endpoint compatível". Para OpenAI, Gemini ou Anthropic a chave nunca é enviada para outro domínio.'
    )
  }
  const baseUrl = provider === 'custom' ? normalizeCustomBaseUrl(settings.baseUrl) : ''
  const messages: AiChatMessage[] = [{ role: 'system', content: systemPrompt }, ...request.messages]
  if (request.context && request.context.trim()) {
    messages.push({
      role: 'user',
      content: `Código VBA em contexto (${request.action ?? 'análise'}):\n\n\`\`\`vba\n${request.context}\n\`\`\``
    })
  }
  return {
    settings,
    provider,
    model: settings.model,
    baseUrl,
    key,
    messages
  }
}

export async function streamChat(
  request: AiChatRequest,
  onDelta: (delta: string) => void,
  onDone: (usage: { inputTokens: number; outputTokens: number; cached: boolean }) => void,
  onError: (message: string) => void,
  systemPrompt = SYSTEM_PROMPT
): Promise<void> {
  if (controllers.size >= MAX_CONCURRENT_REQUESTS || controllers.has(request.requestId)) {
    onError('Demasiados pedidos de IA simultâneos ou identificador repetido.')
    return
  }
  const controller = new AbortController()
  controllers.set(request.requestId, controller)
  let context: ChatContext
  try {
    context = prepare(request, systemPrompt)
  } catch (error) {
    controllers.delete(request.requestId)
    onError(error instanceof Error ? error.message : 'Falha ao preparar o pedido de IA.')
    return
  }

  const key = cacheKey(context.provider, context.model, context.messages)
  if (context.settings.cacheEnabled) {
    const cached = lookupCache(key)
    if (cached) {
      onDelta(cached)
      onDone({ inputTokens: 0, outputTokens: 0, cached: true })
      controllers.delete(request.requestId)
      return
    }
  }

  let text = ''
  try {
    let usage = { inputTokens: 0, outputTokens: 0 }
    if (context.provider === 'gemini') {
      const result = await streamGemini(context, controller.signal, (delta) => {
        text += delta
        onDelta(delta)
      })
      usage = result
    } else if (context.provider === 'anthropic') {
      const result = await streamAnthropic(context, controller.signal, (delta) => {
        text += delta
        onDelta(delta)
      })
      usage = result
    } else {
      const result = await streamOpenAiCompatible(context, controller.signal, (delta) => {
        text += delta
        onDelta(delta)
      })
      usage = result
    }
    if (!usage.inputTokens)
      usage.inputTokens = estimateTokens(context.messages.map((m) => m.content).join(' '))
    if (!usage.outputTokens) usage.outputTokens = estimateTokens(text)
    consumeTokens(usage.inputTokens + usage.outputTokens)
    if (context.settings.cacheEnabled) storeCache(key, text)
    onDone({ ...usage, cached: false })
  } catch (error) {
    if (controller.signal.aborted) {
      onError('Pedido cancelado.')
    } else {
      onError(
        error instanceof Error ? error.message : 'Falha de rede ao contactar o fornecedor de IA.'
      )
    }
  } finally {
    controllers.delete(request.requestId)
  }
}

function estimateTokens(value: string): number {
  return Math.max(1, Math.round(value.length / 4))
}

function cleanInlineText(value: string): string {
  let text = value
  text = text.replace(/^\s*```[a-zA-Z0-9_-]*[ \t]*\r?\n?/, '')
  text = text.replace(/\r?\n?```\s*$/, '')
  text = text.replace(/^`+|`+$/g, '').trimEnd()
  if (!text.trim()) return ''
  if (text.length > 600) return ''
  if (text.split('\n').length > 4) return ''
  if (/^(?:aqui|claro|certamente|sure|certainly|the completion|a sugestão|segue)\b/i.test(text)) {
    return ''
  }
  return text
}

export function completeInline(request: AiInlineRequest): Promise<AiInlineResult> {
  if (typeof request.requestId !== 'string' || request.requestId.length > 128) {
    return Promise.reject(new Error('Identificador de sugestão inválido.'))
  }
  if (typeof request.prefix !== 'string' || typeof request.suffix !== 'string') {
    return Promise.reject(new Error('Contexto de sugestão inválido.'))
  }
  if (request.prefix.length > 6000 || request.suffix.length > 6000) {
    return Promise.reject(new Error('Contexto de sugestão demasiado grande.'))
  }
  if (typeof request.moduleName !== 'string' || request.moduleName.length > 128) {
    return Promise.reject(new Error('Nome de módulo inválido.'))
  }

  const prefix = request.prefix.slice(-2200)
  const suffix = request.suffix.slice(0, 1600)
  const prompt = `Módulo: ${request.moduleName || 'desconhecido'}

Código antes do cursor:
${prefix}
<CURSOR>
${suffix}

Completa o código na posição <CURSOR>. Devolve apenas o texto a inserir, sem repetir o que já está escrito.`

  return new Promise<AiInlineResult>((resolve, reject) => {
    let settled = false
    let timer: ReturnType<typeof setTimeout> | null = null
    let text = ''
    const finish = (result: AiInlineResult): void => {
      if (settled) return
      settled = true
      if (timer) clearTimeout(timer)
      resolve(result)
    }
    const fail = (message: string): void => {
      if (settled) return
      settled = true
      if (timer) clearTimeout(timer)
      reject(new Error(message))
    }
    timer = setTimeout(() => {
      cancel(request.requestId)
      fail('A sugestão de IA excedeu o tempo limite.')
    }, 20000)

    void streamChat(
      {
        requestId: request.requestId,
        messages: [{ role: 'user', content: prompt }]
      },
      (delta) => {
        text += delta
      },
      (usage) => finish({ text: cleanInlineText(text), cached: usage.cached }),
      fail,
      INLINE_SYSTEM_PROMPT
    )
  })
}

async function readSse(
  response: Response,
  signal: AbortSignal,
  onEvent: (data: string) => void
): Promise<void> {
  if (!response.body) throw new Error('O fornecedor não devolveu corpo de resposta.')
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  let received = 0
  while (true) {
    if (signal.aborted) throw new Error('aborted')
    const { done, value } = await reader.read()
    if (done) break
    received += value.byteLength
    if (received > MAX_RESPONSE_BYTES) {
      throw new Error('A resposta do fornecedor excedeu o limite de 16 MB.')
    }
    buffer += decoder.decode(value, { stream: true })
    if (buffer.length > MAX_RESPONSE_BYTES) {
      throw new Error('A resposta do fornecedor excedeu o limite de 16 MB.')
    }
    const parts = buffer.split(/\r?\n/)
    buffer = parts.pop() ?? ''
    for (const line of parts) {
      if (line.startsWith('data:')) {
        const data = line.slice(5).trim()
        if (data && data !== '[DONE]') onEvent(data)
      }
    }
  }
  if (buffer.startsWith('data:')) {
    const data = buffer.slice(5).trim()
    if (data && data !== '[DONE]') onEvent(data)
  }
}

async function assertOk(response: Response, provider: string): Promise<void> {
  if (response.ok) return
  let detail = ''
  try {
    detail = (await response.text()).slice(0, 400)
  } catch {
    detail = ''
  }
  throw new Error(`${provider} respondeu ${response.status}. ${detail}`)
}

async function streamOpenAiCompatible(
  context: ChatContext,
  signal: AbortSignal,
  onDelta: (delta: string) => void
): Promise<{ inputTokens: number; outputTokens: number }> {
  const base = context.baseUrl || 'https://api.openai.com/v1'
  const response = await fetch(`${base}/chat/completions`, {
    method: 'POST',
    signal,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${context.key}`
    },
    body: JSON.stringify({
      model: context.model,
      messages: context.messages,
      temperature: context.settings.temperature,
      max_tokens: context.settings.maxTokens,
      stream: true,
      stream_options: { include_usage: true }
    })
  })
  await assertOk(response, base.includes('openai') ? 'OpenAI' : 'Endpoint')
  let inputTokens = 0
  let outputTokens = 0
  await readSse(response, signal, (data) => {
    try {
      const event = JSON.parse(data) as {
        choices?: Array<{ delta?: { content?: string }; finish_reason?: string }>
        usage?: { prompt_tokens?: number; completion_tokens?: number }
      }
      const delta = event.choices?.[0]?.delta?.content
      if (delta) onDelta(delta)
      if (event.usage?.prompt_tokens) inputTokens = event.usage.prompt_tokens
      if (event.usage?.completion_tokens) outputTokens = event.usage.completion_tokens
    } catch {
      // Ignore keep-alive or malformed fragments.
    }
  })
  return { inputTokens, outputTokens }
}

async function streamGemini(
  context: ChatContext,
  signal: AbortSignal,
  onDelta: (delta: string) => void
): Promise<{ inputTokens: number; outputTokens: number }> {
  const system = context.messages.find((message) => message.role === 'system')?.content ?? ''
  const contents = context.messages
    .filter((message) => message.role !== 'system')
    .map((message) => ({
      role: message.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: message.content }]
    }))
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    context.model
  )}:streamGenerateContent?alt=sse`
  const response = await fetch(url, {
    method: 'POST',
    signal,
    headers: {
      'Content-Type': 'application/json',
      // Key in a header, never in the URL/query string (keeps it out of logs).
      'x-goog-api-key': context.key
    },
    body: JSON.stringify({
      systemInstruction: system ? { parts: [{ text: system }] } : undefined,
      contents,
      generationConfig: {
        temperature: context.settings.temperature,
        maxOutputTokens: context.settings.maxTokens
      }
    })
  })
  await assertOk(response, 'Gemini')
  let inputTokens = 0
  let outputTokens = 0
  await readSse(response, signal, (data) => {
    try {
      const event = JSON.parse(data) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>
        usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number }
      }
      const text =
        event.candidates?.[0]?.content?.parts?.map((part) => part.text ?? '').join('') ?? ''
      if (text) onDelta(text)
      if (event.usageMetadata?.promptTokenCount) inputTokens = event.usageMetadata.promptTokenCount
      if (event.usageMetadata?.candidatesTokenCount)
        outputTokens = event.usageMetadata.candidatesTokenCount
    } catch {
      // ignore
    }
  })
  return { inputTokens, outputTokens }
}

async function streamAnthropic(
  context: ChatContext,
  signal: AbortSignal,
  onDelta: (delta: string) => void
): Promise<{ inputTokens: number; outputTokens: number }> {
  const system = context.messages.find((message) => message.role === 'system')?.content ?? ''
  const messages = context.messages.filter((message) => message.role !== 'system')
  const response = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    signal,
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': context.key,
      'anthropic-version': '2023-06-01'
    },
    body: JSON.stringify({
      model: context.model,
      system,
      messages,
      max_tokens: context.settings.maxTokens,
      temperature: context.settings.temperature,
      stream: true
    })
  })
  await assertOk(response, 'Anthropic')
  let inputTokens = 0
  let outputTokens = 0
  await readSse(response, signal, (data) => {
    try {
      const event = JSON.parse(data) as {
        type?: string
        delta?: { text?: string }
        usage?: { input_tokens?: number; output_tokens?: number }
      }
      if (event.type === 'content_block_delta' && event.delta?.text) onDelta(event.delta.text)
      if (event.type === 'message_start' && event.usage?.input_tokens)
        inputTokens = event.usage.input_tokens
      if (event.type === 'message_delta' && event.usage?.output_tokens)
        outputTokens = event.usage.output_tokens
    } catch {
      // ignore
    }
  })
  return { inputTokens, outputTokens }
}

export function usageSummary(): { usedTokens: number } {
  return { usedTokens: usedTokens() }
}
