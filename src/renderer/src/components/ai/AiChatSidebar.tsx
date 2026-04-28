import React, { useEffect, useRef } from 'react'
import { DocumentAdd20Regular, Lightbulb20Regular, Wand20Regular } from '@fluentui/react-icons'
import { IconMessageCircle, IconRobotFace, IconUser, IconFileCode } from '@tabler/icons-react'
import { Button } from '@renderer/components/ui/button'
import { ScrollArea } from '@renderer/components/ui/scroll-area'
import { Separator } from '@renderer/components/ui/separator'
import { AiChatInput } from './AiChatInput'
import type { ChatMessage, VbaDocument, VbaDocumentMeta } from '@renderer/features/vba/types'
import type { AiQuickAction } from '@renderer/features/vba/services/ai-assistant'

interface AiChatSidebarProps {
  chatInput: string
  setChatInput: (val: string) => void
  chatHistory: ChatMessage[]
  isAsking: boolean
  contextFiles: VbaDocument[]
  allNodes: VbaDocumentMeta[]
  sendPrompt: () => Promise<void>
  runQuickAction: (action: AiQuickAction) => Promise<void>
  addFileToContext: (doc: VbaDocument) => void
  removeFileFromContext: (docId: string) => void
}

export function AiChatSidebar({
  chatInput,
  setChatInput,
  chatHistory,
  isAsking,
  contextFiles,
  allNodes,
  sendPrompt,
  runQuickAction,
  addFileToContext,
  removeFileFromContext
}: AiChatSidebarProps): React.JSX.Element {
  const scrollRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight
    }
  }, [chatHistory, isAsking])

  return (
    <div className="flex h-full flex-col border-l border-border/80 bg-card">
      <div className="border-b border-border/80 px-4 py-3 flex items-center gap-2 bg-muted/20">
        <IconMessageCircle size={18} className="text-primary" />
        <span className="text-sm font-semibold tracking-wide">AI Assistant</span>
      </div>

      <div className="px-3 py-3 bg-muted/10">
        <p className="text-[10px] uppercase tracking-wider text-muted-foreground mb-2 font-semibold">
          Quick Actions
        </p>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            size="sm"
            className="h-8 gap-1.5 text-xs bg-background/50 hover:bg-accent hover:text-accent-foreground"
            onClick={() => runQuickAction('generate-module')}
            disabled={isAsking}
          >
            <DocumentAdd20Regular className="size-4" />
            Generate Module
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="h-8 gap-1.5 text-xs bg-background/50 hover:bg-accent hover:text-accent-foreground"
            onClick={() => runQuickAction('refactor-function')}
            disabled={isAsking}
          >
            <Wand20Regular className="size-4" />
            Refactor
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="h-8 gap-1.5 text-xs bg-background/50 hover:bg-accent hover:text-accent-foreground"
            onClick={() => runQuickAction('explain-code')}
            disabled={isAsking}
          >
            <Lightbulb20Regular className="size-4" />
            Explain
          </Button>
        </div>
      </div>

      <Separator />

      <ScrollArea className="flex-1 px-4 py-4" ref={scrollRef}>
        <div className="flex flex-col gap-4">
          {chatHistory.length === 0 && (
            <div className="flex flex-col items-center justify-center h-full text-center py-10 opacity-60">
              <IconRobotFace size={48} className="mb-4 text-muted-foreground" />
              <p className="text-sm text-muted-foreground">
                Como posso ajudar com o seu código VBA hoje?
              </p>
            </div>
          )}
          {chatHistory.map((message) => (
            <div
              key={message.id}
              className={`flex flex-col gap-1 max-w-[95%] ${
                message.role === 'assistant' ? 'self-start' : 'self-end'
              }`}
            >
              <div className="flex items-center gap-1.5 px-1">
                {message.role === 'assistant' ? (
                  <>
                    <IconRobotFace size={14} className="text-primary" />
                    <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                      Antigravity
                    </span>
                  </>
                ) : (
                  <>
                    <IconUser size={14} className="text-primary" />
                    <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                      Tu
                    </span>
                  </>
                )}
              </div>
              <div
                className={`rounded-2xl px-4 py-2.5 text-sm shadow-sm ${
                  message.role === 'assistant'
                    ? 'bg-muted text-foreground rounded-tl-none border border-border/50'
                    : 'bg-primary text-primary-foreground rounded-tr-none shadow-primary/20'
                }`}
              >
                <p className="whitespace-pre-wrap leading-relaxed">{message.text}</p>
                {message.attachments && message.attachments.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-1.5 border-t border-border/20 pt-2">
                    {message.attachments.map((att) => (
                      <div
                        key={att.id}
                        className="flex items-center gap-1.5 rounded-md bg-background/30 px-2 py-1 text-[10px] font-medium"
                      >
                        <IconFileCode size={12} />
                        {att.name}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ))}
          {isAsking && (
            <div className="self-start flex items-center gap-2 text-xs text-muted-foreground p-2">
              <IconRobotFace size={16} className="animate-pulse" />
              <span className="animate-pulse font-medium">A pensar...</span>
            </div>
          )}
        </div>
      </ScrollArea>

      <div className="border-t border-border/60 p-4 bg-muted/5">
        <AiChatInput
          value={chatInput}
          onChange={setChatInput}
          onSend={sendPrompt}
          disabled={isAsking}
          contextFiles={contextFiles}
          onRemoveContext={removeFileFromContext}
          allNodes={allNodes}
          onAddContext={(node) => {
            // Se o nó já for um VbaDocument (completo), adicionamos
            // Caso contrário, precisaríamos carregar (mas no workspace nodes costumam ser metas)
            // Aqui vamos assumir que o hook addFileToContext lida com a busca do documento completo
            // Mas para simplificar, vamos passar o nó e o hook resolve
            addFileToContext(node as any)
          }}
        />
      </div>


    </div>
  )
}
