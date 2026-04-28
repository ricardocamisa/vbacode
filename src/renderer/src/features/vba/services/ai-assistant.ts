import type { ChatMessage, FileSession, VbaDocument } from "../types"

export type AiQuickAction = "generate-module" | "refactor-function" | "explain-code"

function snippet(content: string): string {
  return content.split("\n").slice(0, 10).join("\n")
}

function buildResponse(
  action: AiQuickAction,
  activeDoc: VbaDocument | null,
): { text: string; patch?: string; newFileName?: string } {
  if (!activeDoc) {
    return { text: "Abra um ficheiro para eu ter contexto e poder ajudar melhor." }
  }

  if (action === "generate-module") {
    return {
      text: `Criei proposta de módulo utilitário para ${activeDoc.name}.`,
      newFileName: "GeneratedHelpers",
      patch: [
        "Option Explicit",
        "",
        "Public Function NormalizeText(ByVal value As String) As String",
        "    NormalizeText = Trim$(value)",
        "End Function",
      ].join("\n"),
    }
  }

  if (action === "refactor-function") {
    return {
      text: `Sugestão de refactor para ${activeDoc.name}: extraia validações para funções privadas e reduza efeitos colaterais.`,
      patch: snippet(activeDoc.content),
    }
  }

  return {
    text: `Resumo do ficheiro ${activeDoc.name}: parece conter rotinas de UI/processamento; considere dividir em camadas.`,
    patch: snippet(activeDoc.content),
  }
}

import { geminiService } from "./gemini"

export class AiAssistantService {
  private key = 'vbacode-chat-history'

  readHistory(): ChatMessage[] {
    const raw = localStorage.getItem(this.key)
    if (!raw) return []
    try {
      return JSON.parse(raw)
    } catch {
      return []
    }
  }

  persistHistory(messages: ChatMessage[]): void {
    localStorage.setItem(this.key, JSON.stringify(messages.slice(-100)))
  }

  async ask(
    prompt: string,
    history: ChatMessage[],
    session: FileSession | null,
    activeDoc: VbaDocument | null,
    contextFiles: VbaDocument[] = [],
    action?: AiQuickAction
  ): Promise<{ assistant: ChatMessage; patch?: string; newFileName?: string }> {
    // Se for uma ação rápida, usamos o gerador de mock por enquanto para manter a lógica de patches
    // Mas o chat principal usa o Gemini real
    if (action) {
      const actionResult = buildResponse(action, activeDoc)
      return {
        assistant: {
          id: crypto.randomUUID(),
          role: 'assistant',
          text: actionResult.text,
          timestamp: Date.now()
        },
        patch: actionResult.patch,
        newFileName: actionResult.newFileName
      }
    }

    try {
      // Injetamos o activeDoc no contexto se não estiver lá
      const finalContext = [...contextFiles]
      if (activeDoc && !finalContext.some((d) => d.id === activeDoc.id)) {
        finalContext.push(activeDoc)
      }

      const responseText = await geminiService.generateResponse(prompt, history, finalContext)

      return {
        assistant: {
          id: crypto.randomUUID(),
          role: 'assistant',
          text: responseText,
          timestamp: Date.now(),
          attachments: finalContext.map(d => ({ id: d.id, name: d.name, type: d.type }))
        }
      }
    } catch (err: any) {
      return {
        assistant: {
          id: crypto.randomUUID(),
          role: 'assistant',
          text: `Erro ao contactar o Antigravity (Gemini): ${err.message}`,
          timestamp: Date.now()
        }
      }
    }
  }
}


export const aiAssistantService = new AiAssistantService()
