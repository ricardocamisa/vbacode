import React from "react"
import { Button } from "@renderer/components/ui/button"
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@renderer/components/ui/tooltip"

interface IconActionButtonProps {
  icon: React.ComponentType<{ className?: string }>
  label: string
  onClick?: () => void
  className?: string
}

export function IconActionButton({
  icon,
  label,
  onClick,
  className,
}: IconActionButtonProps): React.JSX.Element {
  const IconComponent = icon
  return (
    <TooltipProvider delayDuration={150}>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button variant="ghost" size="icon-xs" className={`rounded-sm ${className ?? ""}`} onClick={onClick}>
            <IconComponent className="size-4" />
            <span className="sr-only">{label}</span>
          </Button>
        </TooltipTrigger>
        <TooltipContent side="bottom">
          <p>{label}</p>
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  )
}
