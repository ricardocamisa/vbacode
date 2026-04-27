import React, { useEffect } from 'react'
import { Code20Regular } from '@fluentui/react-icons'
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandShortcut
} from '@renderer/components/ui/command'
import type { VbaDocumentMeta } from '@renderer/features/vba/types'

interface CommandMenuProps {
  open: boolean
  setOpen: React.Dispatch<React.SetStateAction<boolean>>
  nodes: VbaDocumentMeta[]
  onOpenNode: (node: VbaDocumentMeta) => void
}

export function CommandMenu({
  open,
  setOpen,
  nodes,
  onOpenNode
}: CommandMenuProps): React.JSX.Element {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setOpen(true)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [setOpen])

  return (
    <CommandDialog open={open} onOpenChange={setOpen}>
      <Command>
        <CommandInput placeholder="Go to module, class, form..." />
        <CommandList>
          <CommandEmpty>No results.</CommandEmpty>
          <CommandGroup heading="Project">
            {nodes.map((node) => (
              <CommandItem
                key={node.id}
                onSelect={() => {
                  onOpenNode(node)
                  setOpen(false)
                }}
                className="cursor-pointer"
              >
                <Code20Regular className="mr-2" />
                {node.name}
                <CommandShortcut>{node.type}</CommandShortcut>
              </CommandItem>
            ))}
          </CommandGroup>
        </CommandList>
      </Command>
    </CommandDialog>
  )
}
