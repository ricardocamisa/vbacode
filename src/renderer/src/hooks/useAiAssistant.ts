import { useEffect, useState } from 'react'
import {
  aiAssistantService,
  type AiQuickAction
} from '@renderer/features/vba/services/ai-assistant'
import { vbaWorkspaceService } from '@renderer/features/vba/services/vba-workspace'
import type {
  ChatMessage,
  FileSession,
  VbaDocument,
  VbaDocumentMeta
} from '@renderer/features/vba/types'

interface UseAiAssistantProps {
  session: FileSession | null
  activeDocId: string
  activeDoc: VbaDocument | null
  setSession: React.Dispatch<React.SetStateAction<FileSession | null>>
  setActiveDocId: React.Dispatch<React.SetStateAction<string>>
}

export function useAiAssistant({
  session,
  activeDocId,
  activeDoc,
  setSession,
  setActiveDocId
}: UseAiAssistantProps): {
  chatInput: string
  setChatInput: React.Dispatch<React.SetStateAction<string>>
  chatHistory: ChatMessage[]
  isAsking: boolean
  contextFiles: VbaDocument[]
  runQuickAction: (action: AiQuickAction) => Promise<void>
  sendPrompt: () => Promise<void>
  addFileToContext: (meta: VbaDocumentMeta) => void
  removeFileFromContext: (docId: string) => void
} {
  const [chatInput, setChatInput] = useState('')
  const [chatHistory, setChatHistory] = useState<ChatMessage[]>([])
  const [isAsking, setIsAsking] = useState(false)
  const [contextFiles, setContextFiles] = useState<VbaDocument[]>([])

  useEffect(() => {
    setChatHistory(aiAssistantService.readHistory())
  }, [])

  useEffect(() => {
    aiAssistantService.persistHistory(chatHistory)
  }, [chatHistory])

  const runQuickAction = async (action: AiQuickAction): Promise<void> => {
    if (!session) return
    setIsAsking(true)
    const result = await aiAssistantService.ask(
      '',
      chatHistory,
      session,
      activeDoc,
      contextFiles,
      action
    )
    if (result.newFileName) {
      const withFile = vbaWorkspaceService.createDocument(session, 'module', result.newFileName)
      const newId = withFile.project.modules[withFile.project.modules.length - 1]?.id
      setSession(withFile)
      if (newId && result.patch) {
        setSession(
          vbaWorkspaceService.updateDocument(withFile, newId, result.patch, 'AI generated')
        )
        setActiveDocId(newId)
      }
    } else if (result.patch && activeDocId && session) {
      setSession(
        vbaWorkspaceService.updateDocument(session, activeDocId, result.patch, 'AI suggestion')
      )
    }
    setChatHistory((prev) => [...prev, result.assistant])
    setIsAsking(false)
  }

  const sendPrompt = async (): Promise<void> => {
    if (!chatInput.trim()) return
    const userMessage: ChatMessage = {
      id: crypto.randomUUID(),
      role: 'user',
      text: chatInput.trim(),
      timestamp: Date.now(),
      attachments: contextFiles.map((d) => ({ id: d.id, name: d.name, type: d.type }))
    }
    setChatHistory((prev) => [...prev, userMessage])
    setChatInput('')
    setIsAsking(true)

    const result = await aiAssistantService.ask(
      userMessage.text,
      chatHistory,
      session,
      activeDoc,
      contextFiles
    )

    // Efeito de "streaming" simples (opcional, mas melhora o feeling)
    setChatHistory((prev) => [...prev, result.assistant])
    setContextFiles([]) // Limpa contexto após envio
    setIsAsking(false)
  }

  const addFileToContext = (meta: VbaDocumentMeta): void => {
    if (!session) return
    const doc = session.documents[meta.id]
    if (doc && !contextFiles.some((d) => d.id === doc.id)) {
      setContextFiles((prev) => [...prev, doc])
    }
  }

  const removeFileFromContext = (docId: string): void => {
    setContextFiles((prev) => prev.filter((d) => d.id !== docId))
  }

  return {
    chatInput,
    setChatInput,
    chatHistory,
    isAsking,
    contextFiles,
    runQuickAction,
    sendPrompt,
    addFileToContext,
    removeFileFromContext
  }
}
