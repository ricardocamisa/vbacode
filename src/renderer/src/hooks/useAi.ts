import { useEffect, useRef, useState } from 'react'
import type { AiChatMessage, AiChunkEvent, AppSettings } from '../../../shared/api'

export interface ChatEntry {
  id: string
  role: 'user' | 'assistant'
  content: string
  error?: boolean
  streaming?: boolean
}

const ACTION_PROMPTS: Record<string, string> = {
  explicar:
    'Explica este código VBA em detalhe: objectivo, fluxo, dependências, riscos e possíveis erros. Mantém-te factual.',
  otimizar:
    'Analisa este código VBA e propõe uma versão optimizada: performance, legibilidade e robustez. Indica o que mudou e porquê.',
  corrigir:
    'Revê este código VBA e corrige os erros identificados. Explica cada correcção. Se não tiveres a certeza, diz explicitamente.',
  documentar:
    'Gera documentação técnica deste código VBA: propósito, parâmetros, retorno, efeitos colaterais e exemplos de utilização.',
  testes:
    'Cria testes manuais e um procedimento VBA de teste para validar este código, cobrindo casos-limite. Indica como executar.',
  refactor:
    'Refactoriza este código VBA em procedimentos mais pequenos e coesos, sem alterar o comportamento. Mostra o resultado completo.'
}

export interface AiContext {
  moduleName: string
  kind: string
  code: string
  diagnostics: string[]
}

interface UseAiResult {
  messages: ChatEntry[]
  sending: boolean
  send: (text: string, action?: string) => Promise<void>
  stop: () => Promise<void>
  clear: () => void
  lastError: string | null
}

export function useAi(settings: AppSettings | null, context: AiContext | null): UseAiResult {
  const [messages, setMessages] = useState<ChatEntry[]>([])
  const [sending, setSending] = useState(false)
  const [lastError, setLastError] = useState<string | null>(null)
  const activeRequest = useRef<string | null>(null)
  const messagesRef = useRef<ChatEntry[]>([])

  useEffect(() => {
    messagesRef.current = messages
  }, [messages])

  useEffect(() => {
    const unsubscribe = window.api.ai.onChunk((event: AiChunkEvent) => {
      if (event.requestId !== activeRequest.current) return
      if (event.error) {
        setLastError(event.error)
        setMessages((current) =>
          current.map((entry) =>
            entry.streaming
              ? { ...entry, content: entry.content || event.error!, error: true, streaming: false }
              : entry
          )
        )
        setSending(false)
        activeRequest.current = null
        return
      }
      if (event.delta) {
        setMessages((current) =>
          current.map((entry) =>
            entry.streaming ? { ...entry, content: entry.content + event.delta } : entry
          )
        )
      }
      if (event.done) {
        setMessages((current) =>
          current.map((entry) => (entry.streaming ? { ...entry, streaming: false } : entry))
        )
        setSending(false)
        activeRequest.current = null
      }
    })
    return unsubscribe
  }, [])

  const send = async (text: string, action?: string): Promise<void> => {
    if (!settings || !context) return
    const prompt = action
      ? `${ACTION_PROMPTS[action] ?? text}\n\nMódulo: ${context.moduleName} (${context.kind})`
      : text
    const history: AiChatMessage[] = messagesRef.current
      .filter((entry) => !entry.error)
      .slice(-8)
      .map((entry) => ({ role: entry.role, content: entry.content }))
    const userEntry: ChatEntry = {
      id: crypto.randomUUID(),
      role: 'user',
      content: action ? `${ACTION_PROMPTS[action] ?? text}` : text
    }
    const assistantEntry: ChatEntry = {
      id: crypto.randomUUID(),
      role: 'assistant',
      content: '',
      streaming: true
    }
    setMessages((current) => [...current, userEntry, assistantEntry])
    setSending(true)
    setLastError(null)
    const requestId = crypto.randomUUID()
    activeRequest.current = requestId
    try {
      await window.api.ai.chat({
        requestId,
        messages: [...history, { role: 'user', content: prompt }],
        context: context.code,
        action
      })
    } catch (reason) {
      setSending(false)
      activeRequest.current = null
      const message =
        reason instanceof Error ? reason.message : 'Falha ao contactar o serviço de IA.'
      setLastError(message)
      setMessages((current) =>
        current.map((entry) =>
          entry.id === assistantEntry.id
            ? { ...entry, content: message, error: true, streaming: false }
            : entry
        )
      )
    }
  }

  const stop = async (): Promise<void> => {
    if (!activeRequest.current) return
    await window.api.ai.cancel(activeRequest.current)
    activeRequest.current = null
    setSending(false)
    setMessages((current) =>
      current.map((entry) => (entry.streaming ? { ...entry, streaming: false } : entry))
    )
  }

  return {
    messages,
    sending,
    send,
    stop,
    clear: () => setMessages([]),
    lastError
  }
}
