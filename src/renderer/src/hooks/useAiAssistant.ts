import { useEffect, useState } from "react"
import { aiAssistantService, type AiQuickAction } from "@renderer/features/vba/services/ai-assistant"
import { vbaWorkspaceService } from "@renderer/features/vba/services/vba-workspace"
import type { ChatMessage, FileSession, VbaDocument } from "@renderer/features/vba/types"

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
  setActiveDocId,
}: UseAiAssistantProps) {
  const [chatInput, setChatInput] = useState("")
  const [chatHistory, setChatHistory] = useState<ChatMessage[]>([])
  const [isAsking, setIsAsking] = useState(false)

  useEffect(() => {
    setChatHistory(aiAssistantService.readHistory())
  }, [])

  useEffect(() => {
    aiAssistantService.persistHistory(chatHistory)
  }, [chatHistory])

  const runQuickAction = async (action: AiQuickAction): Promise<void> => {
    if (!session) return
    setIsAsking(true)
    const result = await aiAssistantService.ask("", session, activeDoc, action)
    if (result.newFileName) {
      const withFile = vbaWorkspaceService.createDocument(session, "module", result.newFileName)
      const newId = withFile.project.modules[withFile.project.modules.length - 1]?.id
      setSession(withFile)
      if (newId && result.patch) {
        setSession(vbaWorkspaceService.updateDocument(withFile, newId, result.patch, "AI generated"))
        setActiveDocId(newId)
      }
    } else if (result.patch && activeDocId && session) {
      setSession(vbaWorkspaceService.updateDocument(session, activeDocId, result.patch, "AI suggestion"))
    }
    setChatHistory((prev) => [...prev, result.assistant])
    setIsAsking(false)
  }

  const sendPrompt = async (): Promise<void> => {
    if (!chatInput.trim()) return
    const userMessage: ChatMessage = {
      id: crypto.randomUUID(),
      role: "user",
      text: chatInput.trim(),
      timestamp: Date.now(),
    }
    setChatHistory((prev) => [...prev, userMessage])
    setChatInput("")
    setIsAsking(true)
    const result = await aiAssistantService.ask(userMessage.text, session, activeDoc)
    setChatHistory((prev) => [...prev, result.assistant])
    setIsAsking(false)
  }

  return {
    chatInput,
    setChatInput,
    chatHistory,
    isAsking,
    runQuickAction,
    sendPrompt,
  }
}
