import React from 'react'
import {
  DocumentCopy24Regular,
  Search24Regular,
  PuzzlePiece24Regular,
  Settings24Regular
} from '@fluentui/react-icons'
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger
} from '@renderer/components/ui/tooltip'

interface ActivityBarProps {
  isExplorerOpen: boolean
  toggleExplorer: () => void
}

export function ActivityBar({
  isExplorerOpen,
  toggleExplorer
}: ActivityBarProps): React.JSX.Element {
  return (
    <div className="flex h-full w-12 flex-col items-center justify-between border-r border-border/80 bg-sidebar py-2 text-muted-foreground">
      <div className="flex w-full flex-col items-center gap-4">
        <ActivityIcon
          icon={DocumentCopy24Regular}
          label="Explorer"
          isActive={isExplorerOpen}
          onClick={toggleExplorer}
        />
        <ActivityIcon icon={Search24Regular} label="Search" isActive={false} />
        <ActivityIcon icon={PuzzlePiece24Regular} label="Extensions" isActive={false} />
      </div>
      <div className="flex w-full flex-col items-center gap-4">
        <ActivityIcon icon={Settings24Regular} label="Settings" isActive={false} />
      </div>
    </div>
  )
}

function ActivityIcon({
  icon,
  label,
  isActive,
  onClick
}: {
  icon: React.ComponentType<{ className?: string }>
  label: string
  isActive: boolean
  onClick?: () => void
}): React.JSX.Element {
  const IconComponent = icon
  return (
    <TooltipProvider delayDuration={150}>
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type="button"
            className={`relative flex size-12 items-center justify-center transition-colors hover:text-foreground ${
              isActive ? 'text-foreground' : 'text-muted-foreground/70'
            }`}
            onClick={onClick}
          >
            {isActive && <div className="absolute left-0 top-0 h-full w-[2px] bg-primary" />}
            <IconComponent className="size-6 shrink-0" />
            <span className="sr-only">{label}</span>
          </button>
        </TooltipTrigger>
        <TooltipContent side="right">
          <p>{label}</p>
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  )
}
