import type { ChatMessage, VbaDocument } from '../types'

const GEMINI_API_URL = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent'

const SYSTEM_PROMPT = `Você é o Antigravity, um assistente de IA especialista em VBA (Visual Basic for Applications) e Excel.
Sua missão é ajudar o usuário a escrever, depurar e otimizar código VBA com precisão e clareza.
Seja conciso, profissional e sempre forneça soluções robustas.
Ao sugerir código, use blocos de código markdown com a linguagem 'vba'.
Se o usuário fornecer arquivos como contexto, analise-os cuidadosamente antes de responder.`

export class GeminiService {
  private getApiKey(): string | null {
    return localStorage.getItem('vbacode-gemini-api-key')
  }

  async generateResponse(
    prompt: string,
    history: ChatMessage[],
    context: VbaDocument[]
  ): Promise<string> {
    const apiKey = this.getApiKey()
    if (!apiKey) {
      throw new Error('API Key do Gemini não encontrada. Configure-a nas definições do chat.')
    }

    const contextText = context.length > 0 
      ? `\n\nCONTEÚDO DOS ARQUIVOS DE CONTEXTO:\n${context.map(doc => `--- Ficheiro: ${doc.name} ---\n${doc.content}`).join('\n\n')}`
      : ''

    const contents = [
      {
        role: 'user',
        parts: [{ text: SYSTEM_PROMPT }]
      },
      ...history.map(msg => ({
        role: msg.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: msg.text }]
      })),
      {
        role: 'user',
        parts: [{ text: prompt + contextText }]
      }
    ]

    try {
      const response = await fetch(`${GEMINI_API_URL}?key=${apiKey}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ contents })
      })

      if (!response.ok) {
        const error = await response.json()
        throw new Error(error.error?.message || 'Falha ao comunicar com o Gemini')
      }

      const data = await response.json()
      return data.candidates[0].content.parts[0].text
    } catch (err) {
      console.error('Gemini Error:', err)
      throw err
    }
  }
}

export const geminiService = new GeminiService()
