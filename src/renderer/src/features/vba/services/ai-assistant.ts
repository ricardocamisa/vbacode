function extractVbaCode(text: string): string | null {
  // Tenta encontrar bloco vba
  const vbaMatch = text.match(/```vba\n([\s\S]*?)\n```/i)
  if (vbaMatch) return vbaMatch[1].trim()

  // Tenta encontrar bloco genérico se vba falhar
  const generalMatch = text.match(/```[\s\S]*?\n([\s\S]*?)\n```/i)
  if (generalMatch) return generalMatch[1].trim()

  return null
}

import { ChatMessage, FileSession, VbaDocument } from '../types'
import { geminiService } from './gemini'

export type AiQuickAction =
  | 'generate-module'
  | 'refactor-function'
  | 'explain-code'
  | 'ask-anything'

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
    let finalPrompt = prompt
    let systemInstructions = ''

    if (action === 'generate-module') {
      finalPrompt =
        'Crie um novo módulo VBA com funções utilitárias úteis para um projeto Excel. Forneça apenas o código VBA num bloco de código markdown.'
      systemInstructions =
        'O utilizador quer um NOVO módulo. Sugira um nome de ficheiro adequado no início da resposta como "FILENAME: NomeDoModulo".'
    } else if (action === 'refactor-function') {
      if (!activeDoc) throw new Error('Selecione um ficheiro para refactorizar.')
      finalPrompt = `Refactorize o seguinte código VBA do ficheiro ${activeDoc.name} para melhorar a legibilidade e performance:\n\n${activeDoc.content}`
      systemInstructions =
        'Forneça uma explicação breve seguida do código refactorizado num bloco markdown.'
    } else if (action === 'explain-code') {
      if (!activeDoc) throw new Error('Selecione um ficheiro para explicar.')
      finalPrompt = `Explique detalhadamente o que o código no ficheiro ${activeDoc.name} faz:\n\n${activeDoc.content}`
    }

    try {
      const finalContext = [...contextFiles]
      if (activeDoc && !finalContext.some((d) => d.id === activeDoc.id)) {
        finalContext.push(activeDoc)
      }

      const responseText = await geminiService.generateResponse(
        systemInstructions ? `${systemInstructions}\n\n${finalPrompt}` : finalPrompt,
        history,
        finalContext
      )

      const patch = extractVbaCode(responseText)
      let newFileName: string | undefined

      if (action === 'generate-module') {
        const nameMatch = responseText.match(/FILENAME:\s*(\w+)/i)
        newFileName = nameMatch ? nameMatch[1] : 'NewModule'
      }

      return {
        assistant: {
          id: crypto.randomUUID(),
          role: 'assistant',
          text: responseText,
          timestamp: Date.now(),
          attachments: finalContext.map((d) => ({ id: d.id, name: d.name, type: d.type }))
        },
        patch: patch || undefined,
        newFileName
      }
    } catch (err: any) {
      return {
        assistant: {
          id: crypto.randomUUID(),
          role: 'assistant',
          text: `Erro de Produção (Gemini): ${err.message}`,
          timestamp: Date.now()
        }
      }
    }
  }
}

export const aiAssistantService = new AiAssistantService()
