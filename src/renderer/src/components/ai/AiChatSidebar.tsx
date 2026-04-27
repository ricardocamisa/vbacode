import React, { useEffect, useRef } from 'react'
import { DocumentAdd20Regular, Lightbulb20Regular, Wand20Regular } from '@fluentui/react-icons'
import { IconMessageCircle, IconRobotFace, IconUser } from '@tabler/icons-react'
import { Button } from '@renderer/components/ui/button'
import { ScrollArea } from '@renderer/components/ui/scroll-area'
import { Separator } from '@renderer/components/ui/separator'
import { Textarea } from '@renderer/components/ui/textarea'
import type { ChatMessage } from '@renderer/features/vba/types'
import type { AiQuickAction } from '@renderer/features/vba/services/ai-assistant'

interface AiChatSidebarProps {
  chatInput: string
  setChatInput: (val: string) => void
  chatHistory: ChatMessage[]
  isAsking: boolean
  sendPrompt: () => Promise<void>
  runQuickAction: (action: AiQuickAction) => Promise<void>
}

export function AiChatSidebar({
  chatInput,
  setChatInput,
  chatHistory,
  isAsking,
  sendPrompt,
  runQuickAction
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
                How can I help with your VBA code today?
              </p>
            </div>
          )}
          {chatHistory.map((message) => (
            <div
              key={message.id}
              className={`flex flex-col gap-1 max-w-[90%] ${
                message.role === 'assistant' ? 'self-start' : 'self-end'
              }`}
            >
              <div className="flex items-center gap-1.5 px-1">
                {message.role === 'assistant' ? (
                  <>
                    <IconRobotFace size={14} className="text-primary" />
                    <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                      Assistant
                    </span>
                  </>
                ) : (
                  <>
                    <IconUser size={14} className="text-primary" />
                    <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                      You
                    </span>
                  </>
                )}
              </div>
              <div
                className={`rounded-2xl px-4 py-2.5 text-sm shadow-sm ${
                  message.role === 'assistant'
                    ? 'bg-muted text-foreground rounded-tl-none border border-border/50'
                    : 'bg-primary text-primary-foreground rounded-tr-none'
                }`}
              >
                <p className="whitespace-pre-wrap leading-relaxed">{message.text}</p>
              </div>
            </div>
          ))}
          {isAsking && (
            <div className="self-start flex items-center gap-2 text-xs text-muted-foreground p-2">
              <IconRobotFace size={16} className="animate-pulse" />
              <span className="animate-pulse">Thinking...</span>
            </div>
          )}
        </div>
      </ScrollArea>

      <div className="border-t border-border/80 p-4 bg-muted/10">
        <Textarea
          value={chatInput}
          onChange={(event) => setChatInput(event.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault()
              sendPrompt()
            }
          }}
          placeholder="Talk to the assistant... (Enter to send)"
          className="min-h-20 text-sm resize-none rounded-xl bg-background border-border focus-visible:ring-1"
        />
        <Button
          className="mt-3 w-full rounded-lg font-medium shadow-sm transition-all"
          onClick={sendPrompt}
          disabled={isAsking || !chatInput.trim()}
        >
          Send Message
        </Button>
      </div>
    </div>
  )
}
