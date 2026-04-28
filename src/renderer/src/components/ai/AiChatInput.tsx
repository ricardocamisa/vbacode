import { Paperclip, Globe, ArrowUp, AtSign, X, Settings, FileCode } from 'lucide-react'
import React, { useRef, useEffect, useState } from 'react'
import { Button } from '@renderer/components/ui/button'
import { Textarea } from '@renderer/components/ui/textarea'
import { cn } from '@renderer/lib/utils'
import type { VbaDocument, VbaDocumentMeta } from '@renderer/features/vba/types'
import { Popover, PopoverContent, PopoverTrigger } from '@renderer/components/ui/popover'
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList
} from '@renderer/components/ui/command'

interface AiChatInputProps {
  value: string
  onChange: (val: string) => void
  onSend: () => void
  disabled?: boolean
  placeholder?: string
  contextFiles?: VbaDocument[]
  allNodes?: VbaDocumentMeta[]
  onRemoveContext?: (id: string) => void
  onAddContext?: (node: VbaDocumentMeta) => void
}

export function AiChatInput({
  value,
  onChange,
  onSend,
  disabled,
  placeholder = 'Ask, search, or make anything...',
  contextFiles = [],
  allNodes = [],
  onRemoveContext,
  onAddContext
}: AiChatInputProps): React.JSX.Element {
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const [isPopoverOpen, setIsPopoverOpen] = useState(false)

  // Auto-resize textarea
  useEffect(() => {
    const textarea = textareaRef.current
    if (textarea) {
      textarea.style.height = 'auto'
      textarea.style.height = `${Math.min(textarea.scrollHeight, 200)}px`
    }
  }, [value])

  const handleKeyDown = (e: React.KeyboardEvent): void => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      if (value.trim() && !disabled) {
        onSend()
      }
    }
  }

  const setApiKey = () => {
    const key = window.prompt(
      'Insira a sua Gemini API Key:',
      localStorage.getItem('vbacode-gemini-api-key') || ''
    )
    if (key !== null) {
      localStorage.setItem('vbacode-gemini-api-key', key)
    }
  }

  return (
    <div className="relative flex flex-col gap-2 rounded-2xl border border-border/50 bg-card/30 p-3 shadow-lg focus-within:border-primary/40 focus-within:ring-1 focus-within:ring-primary/20 transition-all duration-300 group">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2 flex-wrap">
          <Popover open={isPopoverOpen} onOpenChange={setIsPopoverOpen}>
            <PopoverTrigger asChild>
              <Button
                variant="ghost"
                size="sm"
                className="h-7 px-2.5 text-[11px] font-semibold text-muted-foreground hover:bg-primary/10 hover:text-primary gap-1.5 rounded-lg border border-border/40 bg-background/50 transition-colors"
              >
                <AtSign className="size-3" />
                Add context
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-[240px] p-0" align="start">
              <Command>
                <CommandInput placeholder="Procurar ficheiro..." />
                <CommandList>
                  <CommandEmpty>Nenhum ficheiro encontrado.</CommandEmpty>
                  <CommandGroup heading="Ficheiros do Projeto">
                    {allNodes
                      .filter((n) => n.type !== 'excel' || n.name.includes('.')) // Filtro básico para evitar pastas se necessário
                      .map((node) => (
                        <CommandItem
                          key={node.id}
                          onSelect={() => {
                            onAddContext?.(node)
                            setIsPopoverOpen(false)
                          }}
                          className="flex items-center gap-2"
                        >
                          <FileCode className="size-3.5 text-muted-foreground" />
                          <span className="truncate">{node.name}</span>
                        </CommandItem>
                      ))}
                  </CommandGroup>
                </CommandList>
              </Command>
            </PopoverContent>
          </Popover>

          {contextFiles.map((doc) => (
            <div
              key={doc.id}
              className="flex items-center gap-1.5 rounded-lg bg-primary/10 border border-primary/20 px-2 py-0.5 text-[10px] font-semibold text-primary animate-in fade-in zoom-in duration-200"
            >
              <span>{doc.name}</span>
              <button
                onClick={() => onRemoveContext?.(doc.id)}
                className="hover:text-primary/70 transition-colors"
              >
                <X className="size-3" />
              </button>
            </div>
          ))}
        </div>

        <Button
          variant="ghost"
          size="icon"
          onClick={setApiKey}
          className="size-7 text-muted-foreground hover:text-primary"
          title="Configurar API Key"
        >
          <Settings className="size-3.5" />
        </Button>
      </div>

      <Textarea
        ref={textareaRef}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={handleKeyDown}
        placeholder={placeholder}
        className="min-h-[44px] w-full resize-none border-0 bg-transparent p-0 text-[14px] focus-visible:ring-0 placeholder:text-muted-foreground/50 leading-relaxed scrollbar-none"
        disabled={disabled}
      />

      <div className="flex items-center justify-between pt-1">
        <div className="flex items-center gap-1">
          <Button
            variant="ghost"
            size="icon"
            className="size-8 text-muted-foreground hover:bg-primary/10 hover:text-primary rounded-lg transition-colors"
          >
            <Paperclip className="size-4" />
          </Button>

          <div className="h-4 w-[1px] bg-border/40 mx-1.5" />

          <Button
            variant="ghost"
            size="sm"
            className="h-8 px-2.5 text-xs text-muted-foreground hover:bg-primary/10 hover:text-primary gap-1.5 rounded-lg transition-colors"
          >
            <span className="font-semibold">Auto</span>
          </Button>

          <Button
            variant="ghost"
            size="sm"
            className="h-8 px-2.5 text-xs text-muted-foreground hover:bg-primary/10 hover:text-primary gap-1.5 rounded-lg transition-colors"
          >
            <Globe className="size-3.5" />
            <span className="font-semibold">All Sources</span>
          </Button>
        </div>

        <Button
          size="icon"
          className={cn(
            'size-8 rounded-full transition-all duration-300 shadow-sm active:scale-95',
            value.trim()
              ? 'bg-primary text-primary-foreground hover:bg-primary/90 hover:shadow-primary/20 hover:shadow-lg'
              : 'bg-muted text-muted-foreground/40 cursor-not-allowed opacity-50'
          )}
          onClick={onSend}
          disabled={!value.trim() || disabled}
        >
          <ArrowUp className="size-4 stroke-[3px]" />
        </Button>
      </div>
    </div>
  )
}


