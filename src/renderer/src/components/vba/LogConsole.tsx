import React, { useRef, useEffect } from 'react'
import {
  Info16Regular,
  ErrorCircle16Regular,
  Warning16Regular,
  CheckmarkCircle16Regular,
  Delete16Regular,
  ChevronDown16Regular,
  ChevronUp16Regular,
  ChevronRight16Regular
} from '@fluentui/react-icons'
import { ScrollArea } from '@renderer/components/ui/scroll-area'
import type { LogEntry } from '@renderer/hooks/useWorkspace'

interface LogConsoleProps {
  logs: LogEntry[]
  onClear: () => void
  isCollapsed: boolean
  onToggleCollapse: () => void
}

export function LogConsole({ logs, onClear, isCollapsed, onToggleCollapse }: LogConsoleProps): React.JSX.Element {
  const scrollRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!isCollapsed && scrollRef.current) {
      const scrollContainer = scrollRef.current.querySelector('[data-radix-scroll-area-viewport]')
      if (scrollContainer) {
        scrollContainer.scrollTop = 0 
      }
    }
  }, [logs, isCollapsed])

  const getIcon = (type: LogEntry['type']) => {
    switch (type) {
      case 'error': return <ErrorCircle16Regular className="text-destructive shrink-0" />
      case 'warning': return <Warning16Regular className="text-amber-500 shrink-0" />
      case 'success': return <CheckmarkCircle16Regular className="text-emerald-500 shrink-0" />
      default: return <Info16Regular className="text-blue-400 shrink-0" />
    }
  }

  return (
    <div className={`flex flex-col bg-background border-t border-border select-none transition-all ${isCollapsed ? 'h-9' : 'h-full'}`}>
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-1.5 bg-muted/20 border-b border-border shrink-0 cursor-pointer" onClick={onToggleCollapse}>
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-1.5">
            {isCollapsed ? <ChevronRight16Regular className="size-3" /> : <ChevronDown16Regular className="size-3" />}
            <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
              Output
              <span className="bg-muted px-1.5 py-0.5 rounded-full text-[9px] font-mono">{logs.length}</span>
            </span>
          </div>
          {!isCollapsed && (
            <div className="flex items-center gap-2 border-l border-border pl-4 animate-in fade-in slide-in-from-left-2">
               <span className="text-[11px] text-foreground font-medium">VBA Extraction</span>
               <ChevronDown16Regular className="size-3 text-muted-foreground" />
            </div>
          )}
        </div>
        <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
          {!isCollapsed && (
            <button 
              onClick={onClear}
              className="p-1 hover:bg-muted rounded-md text-muted-foreground hover:text-foreground transition-colors"
              title="Clear Console"
            >
              <Delete16Regular className="size-3.5" />
            </button>
          )}
          <button 
            onClick={onToggleCollapse}
            className="p-1 hover:bg-muted rounded-md text-muted-foreground hover:text-foreground transition-colors"
          >
            {isCollapsed ? <ChevronUp16Regular className="size-3.5" /> : <SubtractIcon />}
          </button>
        </div>
      </div>

      {/* Content */}
      {!isCollapsed && (
        <ScrollArea ref={scrollRef} className="flex-1 font-mono text-[12px] leading-relaxed">
          <div className="p-3 flex flex-col gap-1">
            {logs.length === 0 ? (
              <div className="text-muted-foreground/40 italic p-2">No activity recorded...</div>
            ) : (
              logs.map((log) => (
                <div key={log.id} className="flex items-start gap-2.5 py-0.5 group">
                  <span className="text-muted-foreground/50 shrink-0 tabular-nums">[{log.timestamp}]</span>
                  <div className="flex items-center gap-2 text-foreground/90">
                    {getIcon(log.type)}
                    <span className="break-all whitespace-pre-wrap">{log.message}</span>
                  </div>
                </div>
              ))
            )}
          </div>
        </ScrollArea>
      )}
    </div>
  )
}

function SubtractIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 20 20" fill="currentColor">
      <rect x="4" y="9" width="12" height="2" rx="1" />
    </svg>
  )
}
