import React, { useState } from 'react'
import {
  Folder20Filled,
  FolderOpen20Filled,
  ChevronRight16Regular,
  ChevronDown16Regular,
  DocumentText20Regular,
  WindowApps20Regular,
  Box20Regular,
  DocumentFolder20Regular,
  Table20Regular,
  Tag20Regular,
  Add20Regular
} from '@fluentui/react-icons'
import { IconCode } from '@tabler/icons-react'
import { ScrollArea } from '@renderer/components/ui/scroll-area'
import { Button } from '@renderer/components/ui/button'
import type { FileSession, VbaDocumentMeta } from '@renderer/features/vba/types'

interface SidebarTreeProps {
  session: FileSession | null
  activeDocId?: string
  onOpenNode: (node: VbaDocumentMeta) => void
  onSelectFile?: () => void
  onAddNode?: (type: 'form' | 'module' | 'class') => void
  onRenameNode?: (id: string, newName: string) => void
}

export function SidebarTree({
  session,
  activeDocId,
  onOpenNode,
  onSelectFile,
  onAddNode,
  onRenameNode
}: SidebarTreeProps): React.JSX.Element {
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editingName, setEditingName] = useState('')
  const [isRibbonOpen, setIsRibbonOpen] = useState(true)

  const truncate = (text: string, max: number): string => {
    return text.length > max ? text.substring(0, max) + '...' : text
  }

  return (
    <div className="flex h-full flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground select-none overflow-hidden">
      <div className="flex items-center justify-between px-4 py-2 border-b border-sidebar-border/50 bg-muted/10">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-sidebar-foreground/90">
          Explorer
        </span>
        {session && (
          <button className="p-0.5 hover:bg-sidebar-accent rounded-sm text-muted-foreground hover:text-foreground transition-colors">
            <Add20Regular className="size-4" />
          </button>
        )}
      </div>
      <ScrollArea className="h-full">
        {!session && (
          <div className="p-6 text-center text-xs text-muted-foreground flex flex-col items-center gap-4 mt-8">
            <div className="flex justify-center text-primary/20 bg-muted/30 p-4 rounded-full">
              <IconCode size={40} stroke={1} />
            </div>
            <p className="leading-relaxed opacity-80">
              No VBA project loaded. Start by opening an Excel file.
            </p>
            <Button
              variant="outline"
              size="sm"
              className="mt-2 w-full gap-2 border-primary/20 hover:border-primary/50 hover:bg-primary/5 text-[11px]"
              onClick={onSelectFile}
            >
              <DocumentFolder20Regular className="size-4" />
              Open Project
            </Button>
          </div>
        )}
        {session && (
          <div className="flex flex-col text-[13px] font-sans py-2">
            {/* Project Root */}
            <div
              className="flex items-center gap-1 px-2 py-1.5 font-bold text-sidebar-foreground cursor-default group"
              title={session.project.name}
            >
              <ChevronDown16Regular className="opacity-80 shrink-0 size-4 text-muted-foreground" />
              <DocumentFolder20Regular className="text-[#41a85f] shrink-0 size-5" />
              <span className="truncate ml-1 text-[13px] font-bold tracking-tight text-foreground/90">
                VBAProject ({truncate(session.project.name, 20)})
              </span>
            </div>

            {/* Tree Sections */}
            <div className="flex flex-col">
              <TreeFolder
                title="Microsoft Excel Objects"
                nodes={session.project.excelObjects}
                onOpen={onOpenNode}
                activeDocId={activeDocId}
                iconType="excel"
                extension=""
                editingId={editingId}
                setEditingId={setEditingId}
                editingName={editingName}
                setEditingName={setEditingName}
              />
              <TreeFolder
                title="Forms"
                nodes={session.project.forms}
                onOpen={onOpenNode}
                onAdd={onAddNode ? () => onAddNode('form') : undefined}
                onRename={onRenameNode}
                activeDocId={activeDocId}
                iconType="form"
                extension=".frm"
                editingId={editingId}
                setEditingId={setEditingId}
                editingName={editingName}
                setEditingName={setEditingName}
              />
              <TreeFolder
                title="Modules"
                nodes={session.project.modules}
                onOpen={onOpenNode}
                onAdd={onAddNode ? () => onAddNode('module') : undefined}
                onRename={onRenameNode}
                activeDocId={activeDocId}
                iconType="module"
                extension=".bas"
                editingId={editingId}
                setEditingId={setEditingId}
                editingName={editingName}
                setEditingName={setEditingName}
              />
              <TreeFolder
                title="Class Modules"
                nodes={session.project.classes}
                onOpen={onOpenNode}
                onAdd={onAddNode ? () => onAddNode('class') : undefined}
                onRename={onRenameNode}
                activeDocId={activeDocId}
                iconType="class"
                extension=".cls"
                editingId={editingId}
                setEditingId={setEditingId}
                editingName={editingName}
                setEditingName={setEditingName}
              />

              {/* Ribbon Folder Style */}
              <div className="flex flex-col mt-0.5">
                <div 
                  className="flex items-center justify-between hover:bg-sidebar-accent transition-colors group/folder ml-3 pr-2"
                >
                  <div 
                    className="flex flex-1 items-center gap-1 py-1 cursor-pointer"
                    onClick={() => setIsRibbonOpen(!isRibbonOpen)}
                  >
                    {isRibbonOpen ? (
                      <ChevronDown16Regular className="text-muted-foreground shrink-0 size-3" />
                    ) : (
                      <ChevronRight16Regular className="text-muted-foreground shrink-0 size-3" />
                    )}
                    {isRibbonOpen ? (
                      <FolderOpen20Filled className="text-yellow-500/80 shrink-0 size-4" />
                    ) : (
                      <Folder20Filled className="text-yellow-500/80 shrink-0 size-4" />
                    )}
                    <span className="truncate ml-1">
                      Ribbon Customization ({session.project.ribbon ? 1 : 0})
                    </span>
                  </div>
                </div>
                {isRibbonOpen && session.project.ribbon && (
                  <div
                    tabIndex={0}
                    className={`flex items-center gap-1.5 px-2 py-1 pl-[38px] cursor-pointer outline-none transition-colors ${
                      activeDocId === session.project.ribbon.id
                        ? 'bg-sidebar-accent text-sidebar-accent-foreground font-medium'
                        : 'hover:bg-sidebar-accent/50 text-sidebar-foreground/80 focus:bg-sidebar-accent/30'
                    }`}
                    onClick={() => onOpenNode(session.project.ribbon!)}
                  >
                    <Tag20Regular className="text-purple-500 shrink-0 size-4" />
                    <span className="truncate text-[12.5px]">customUI.xml</span>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </ScrollArea>
    </div>
  )
}

function TreeFolder({
  title,
  nodes,
  onOpen,
  onAdd,
  onRename,
  activeDocId,
  iconType,
  extension,
  editingId,
  setEditingId,
  editingName,
  setEditingName
}: {
  title: string
  nodes: VbaDocumentMeta[]
  onOpen: (node: VbaDocumentMeta) => void
  onAdd?: () => void
  onRename?: (id: string, newName: string) => void
  activeDocId?: string
  iconType: 'form' | 'module' | 'class' | 'excel'
  extension: string
  editingId: string | null
  setEditingId: (id: string | null) => void
  editingName: string
  setEditingName: (name: string) => void
}): React.JSX.Element | null {
  const [isOpen, setIsOpen] = useState(true)

  const getIcon = (): React.ReactNode => {
    switch (iconType) {
      case 'form':
        return <WindowApps20Regular className="text-amber-500 shrink-0 size-4" />
      case 'module':
        return <DocumentText20Regular className="text-blue-500 shrink-0 size-4" />
      case 'class':
        return <Box20Regular className="text-orange-500 shrink-0 size-4" />
      case 'excel':
        return <Table20Regular className="text-emerald-600 shrink-0 size-4" />
      default:
        return <DocumentText20Regular className="text-muted-foreground shrink-0 size-4" />
    }
  }

  return (
    <div className="flex flex-col mt-0.5">
      <div className="flex items-center justify-between hover:bg-sidebar-accent transition-colors group/folder ml-3 pr-2">
        <div
          className="flex flex-1 items-center gap-1 py-1 cursor-pointer"
          onClick={() => setIsOpen(!isOpen)}
        >
          {isOpen ? (
            <ChevronDown16Regular className="text-muted-foreground shrink-0 size-3" />
          ) : (
            <ChevronRight16Regular className="text-muted-foreground shrink-0 size-3" />
          )}
          {isOpen ? (
            <FolderOpen20Filled className="text-yellow-500/80 shrink-0 size-4" />
          ) : (
            <Folder20Filled className="text-yellow-500/80 shrink-0 size-4" />
          )}
          <span className="truncate ml-1">
            {title} ({nodes.length})
          </span>
        </div>
        {onAdd && (
          <button
            className="hidden group-hover/folder:flex p-0.5 hover:bg-sidebar-accent rounded-sm text-muted-foreground hover:text-foreground transition-colors"
            title={`Add ${title.replace('Modules', 'Module').replace('Forms', 'Form')}`}
            onClick={(e) => {
              e.stopPropagation()
              onAdd()
            }}
          >
            <Add20Regular className="size-3.5" />
          </button>
        )}
      </div>

      {isOpen && (
        <div className="flex flex-col">
          {nodes.map((node) => {
            const isActive = activeDocId === node.id
            const isEditing = editingId === node.id

            const startEditing = (): void => {
              setEditingId(node.id)
              setEditingName(node.name)
            }

            const confirmRename = (): void => {
              if (editingName.trim() && editingName.trim() !== node.name) {
                onRename?.(node.id, editingName.trim())
              }
              setEditingId(null)
            }

            return (
              <div
                key={node.id}
                tabIndex={0}
                className={`flex items-center gap-1.5 px-2 py-1 pl-[38px] cursor-pointer outline-none transition-colors ${
                  isActive
                    ? 'bg-sidebar-accent text-sidebar-accent-foreground font-medium'
                    : 'hover:bg-sidebar-accent/50 text-sidebar-foreground/80 focus:bg-sidebar-accent/30'
                }`}
                onClick={() => onOpen(node)}
                onKeyDown={(e) => {
                  if (e.key === 'F2') {
                    e.preventDefault()
                    startEditing()
                  }
                }}
              >
                {getIcon()}
                {isEditing ? (
                  <input
                    autoFocus
                    className="bg-background text-foreground border border-primary/50 rounded px-1 py-0 w-full text-[12.5px] outline-none"
                    value={editingName}
                    onChange={(e) => setEditingName(e.target.value)}
                    onFocus={(e) => e.target.select()}
                    onBlur={confirmRename}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') confirmRename()
                      if (e.key === 'Escape') setEditingId(null)
                    }}
                    onClick={(e) => e.stopPropagation()}
                  />
                ) : (
                  <span className="truncate text-[12.5px]">
                    {node.name}
                    {extension}
                    {node.displayName && node.displayName !== node.name && (
                      <span className="ml-1.5 opacity-50 text-[11px]">({node.displayName})</span>
                    )}
                  </span>
                )}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
