import React, { useState, useEffect, useRef } from 'react'
import Editor, { loader } from '@monaco-editor/react'
import {
  WindowApps20Regular,
  Box20Regular,
  Table20Regular,
  DocumentText20Regular,
  Dismiss16Regular,
  Tag20Regular,
  ArrowSync20Regular,
  DocumentFolder20Regular
} from '@fluentui/react-icons'
import { IconCodeCircle } from '@tabler/icons-react'
import { useTheme } from 'next-themes'
import { Button } from '@renderer/components/ui/button'
import { Card, CardDescription, CardHeader, CardTitle } from '@renderer/components/ui/card'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@renderer/components/ui/select'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle
} from '@renderer/components/ui/alert-dialog'
import type { FileSession, VbaDocument, VbaNodeType } from '@renderer/features/vba/types'
import * as monaco from 'monaco-editor'
import { setupVbaLanguage, updateDiagnostics } from '@renderer/features/vba/services/vba-language'

// Configurar o loader para usar a versão local
loader.config({ monaco })

interface EditorAreaProps {
  session: FileSession | null
  activeDoc: VbaDocument | null
  openTabIds: string[]
  setOpenTabIds: React.Dispatch<React.SetStateAction<string[]>>
  setActiveDocId: (id: string) => void
  updateCode: (value: string | undefined) => void
  closeTab: (id: string) => void
  onSaveProject?: () => Promise<void>
  onSelectFile?: () => void
  onCreateObject?: (type: 'module' | 'class' | 'form') => void
  modifiedDocIds: string[]
}

interface VbaProcedure {
  name: string
  type: string
  line: number
}

export function EditorArea({
  session,
  activeDoc,
  openTabIds,
  setOpenTabIds,
  setActiveDocId,
  updateCode,
  closeTab,
  onSaveProject,
  onSelectFile,
  onCreateObject,
  modifiedDocIds
}: EditorAreaProps): React.JSX.Element {
  const [procedures, setProcedures] = useState<VbaProcedure[]>([])
  const [selectedProcedure, setSelectedProcedure] = useState<string>('(Declarations)')
  const [draggedIndex, setDraggedIndex] = useState<number | null>(null)
  const [tabToClose, setTabToClose] = useState<string | null>(null)
  const editorRef = useRef<monaco.editor.IStandaloneCodeEditor | null>(null)
  const tabContainerRef = useRef<HTMLDivElement>(null)
  const { theme } = useTheme()

  // Parser: Extract Subs, Functions, Properties
  useEffect(() => {
    if (activeDoc?.content && activeDoc.type !== 'ribbon') {
      const lines = activeDoc.content.split('\n')
      const foundProcedures: VbaProcedure[] = []
      const procRegex =
        /^(?:(?:Public|Private|Friend|Static)\s+)*(Sub|Function|Property(?:\s+(?:Get|Let|Set))?)\s+([a-zA-Z0-9_]+)/i

      lines.forEach((line, index) => {
        const match = line.trim().match(procRegex)
        if (match) {
          foundProcedures.push({
            type: match[1],
            name: match[2],
            line: index + 1
          })
        }
      })
      setProcedures(foundProcedures)
    } else {
      setProcedures([])
      setSelectedProcedure('(Declarations)')
    }
  }, [activeDoc?.content, activeDoc?.id])

  // Cursor Tracking
  useEffect(() => {
    if (!editorRef.current || procedures.length === 0) return
    const disposable = editorRef.current.onDidChangeCursorPosition(
      (e: monaco.editor.ICursorPositionChangedEvent) => {
        const line = e.position.lineNumber
        let currentProc = '(Declarations)'
        const sortedProcs = [...procedures].sort((a, b) => b.line - a.line)
        for (const proc of sortedProcs) {
          if (line >= proc.line) {
            currentProc = proc.name
            break
          }
        }
        setSelectedProcedure(currentProc)
      }
    )
    return () => disposable.dispose()
  }, [procedures])

  // Diagnostics (Linting)
  useEffect(() => {
    if (!editorRef.current || !activeDoc) return
    const model = editorRef.current.getModel()
    if (model && activeDoc.type !== 'ribbon') {
      updateDiagnostics(model, monaco)
    }
  }, [activeDoc?.content])

  const handleEditorMount = (
    editor: monaco.editor.IStandaloneCodeEditor,
    monaco: typeof import('monaco-editor')
  ): void => {
    editorRef.current = editor
    setupVbaLanguage(monaco)
  }

  const navigateToLine = (line: number, procName: string): void => {
    setSelectedProcedure(procName)
    if (editorRef.current) {
      editorRef.current.revealLineInCenter(line)
      editorRef.current.setPosition({ lineNumber: line, column: 1 })
      editorRef.current.focus()
    }
  }

  // Drag and Drop Logic
  const handleDragStart = (e: React.DragEvent, index: number): void => {
    setDraggedIndex(index)
    e.dataTransfer.effectAllowed = 'move'
  }

  const handleDragOver = (e: React.DragEvent, index: number): void => {
    e.preventDefault()
    if (draggedIndex === null || draggedIndex === index) return

    const newTabs = [...openTabIds]
    const [moved] = newTabs.splice(draggedIndex, 1)
    newTabs.splice(index, 0, moved)
    setOpenTabIds(newTabs)
    setDraggedIndex(index)
  }

  const handleDragEnd = (): void => {
    setDraggedIndex(null)
  }

  if (!session) {
    return (
      <div className="flex h-full flex-col items-center justify-center bg-background text-muted-foreground p-6">
        <IconCodeCircle size={80} className="mb-6 opacity-10" />
        <h2 className="text-3xl font-black mb-3 tracking-[0.3em] text-foreground">VBACODE</h2>
        <p className="text-sm opacity-70 text-center max-w-sm mb-8 leading-relaxed">
          Open a VBA project to start editing your code intelligently and integrated.
        </p>
        <Button
          size="lg"
          className="gap-3 shadow-lg px-8 py-6 rounded-xl font-semibold transition-all hover:scale-105"
          onClick={onSelectFile}
        >
          <DocumentFolder20Regular className="size-5" />
          Select Excel Project
        </Button>
      </div>
    )
  }

  if (!activeDoc) {
    return (
      <div className="flex h-full flex-col items-center justify-center bg-background text-muted-foreground p-12">
        <div className="relative mb-10">
          <div className="absolute inset-0 blur-3xl bg-primary/10 rounded-full scale-150 animate-pulse" />
          <IconCodeCircle size={100} className="relative z-10 opacity-20 text-primary" />
        </div>

        <h3 className="text-xl font-bold mb-2 text-foreground tracking-tight">Start Coding</h3>
        <p className="text-sm opacity-60 text-center max-w-sm mb-10 leading-relaxed">
          Select a file from the sidebar explorer or create a new component for your project.
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 w-full max-w-2xl px-4">
          <Card
            className="cursor-pointer bg-muted/20 border-border/50 hover:border-primary/50 hover:bg-primary/5 transition-all group shadow-none"
            onClick={() => onCreateObject?.('module')}
          >
            <CardHeader className="items-center text-center gap-4">
              <div className="p-3 rounded-xl bg-primary/10 text-primary group-hover:scale-110 transition-transform">
                <DocumentText20Regular className="size-8" />
              </div>
              <div className="flex flex-col gap-1">
                <CardTitle className="text-sm">Module</CardTitle>
                <CardDescription className="text-[10px] uppercase tracking-wider">
                  New .bas file
                </CardDescription>
              </div>
            </CardHeader>
          </Card>

          <Card
            className="cursor-pointer bg-muted/20 border-border/50 hover:border-primary/50 hover:bg-primary/5 transition-all group shadow-none"
            onClick={() => onCreateObject?.('class')}
          >
            <CardHeader className="items-center text-center gap-4">
              <div className="p-3 rounded-xl bg-primary/10 text-primary group-hover:scale-110 transition-transform">
                <Box20Regular className="size-8" />
              </div>
              <div className="flex flex-col gap-1">
                <CardTitle className="text-sm">Class</CardTitle>
                <CardDescription className="text-[10px] uppercase tracking-wider">
                  New .cls file
                </CardDescription>
              </div>
            </CardHeader>
          </Card>

          <Card
            className="cursor-pointer bg-muted/20 border-border/50 hover:border-primary/50 hover:bg-primary/5 transition-all group shadow-none"
            onClick={() => onCreateObject?.('form')}
          >
            <CardHeader className="items-center text-center gap-4">
              <div className="p-3 rounded-xl bg-primary/10 text-primary group-hover:scale-110 transition-transform">
                <WindowApps20Regular className="size-8" />
              </div>
              <div className="flex flex-col gap-1">
                <CardTitle className="text-sm">Form</CardTitle>
                <CardDescription className="text-[10px] uppercase tracking-wider">
                  New .frm file
                </CardDescription>
              </div>
            </CardHeader>
          </Card>
        </div>
      </div>
    )
  }

  const getExtension = (type: VbaNodeType): string => {
    if (type === 'form') return '.frm'
    if (type === 'class') return '.cls'
    if (type === 'excel') return '.sheet'
    if (type === 'ribbon') return '.xml'
    return '.bas'
  }

  const getTabIcon = (type: VbaNodeType): React.JSX.Element => {
    switch (type) {
      case 'excel':
        return <Table20Regular className="text-emerald-600 shrink-0 size-4" />
      case 'form':
        return <WindowApps20Regular className="text-amber-500 shrink-0 size-4" />
      case 'module':
        return <DocumentText20Regular className="text-blue-500 shrink-0 size-4" />
      case 'class':
        return <Box20Regular className="text-orange-500 shrink-0 size-4" />
      case 'ribbon':
        return <Tag20Regular className="text-purple-500 shrink-0 size-4" />
      default:
        return <DocumentText20Regular className="text-muted-foreground shrink-0 size-4" />
    }
  }

  return (
    <div className="flex h-full flex-col bg-background overflow-hidden">
      {/* Area de Tabs */}
      <div
        ref={tabContainerRef}
        className="flex bg-muted/20 border-b border-border overflow-x-auto no-scrollbar h-9 shrink-0 scroll-smooth"
        onWheel={(e) => {
          if (tabContainerRef.current) {
            tabContainerRef.current.scrollLeft += e.deltaY
          }
        }}
      >
        {openTabIds.map((tabId, index) => {
          const doc = session.documents[tabId]
          if (!doc) return null
          const isActive = activeDoc.id === tabId
          const isModified = modifiedDocIds.includes(tabId)
          return (
            <div
              key={tabId}
              draggable
              onDragStart={(e) => handleDragStart(e, index)}
              onDragOver={(e) => handleDragOver(e, index)}
              onDragEnd={handleDragEnd}
              onClick={() => setActiveDocId(tabId)}
              className={`group flex items-center h-full min-w-fit max-w-50 border-r border-border px-3 text-[12px] font-sans cursor-pointer select-none transition-all ${
                isActive
                  ? 'bg-background border-t-2 border-t-primary text-foreground'
                  : 'bg-muted/10 text-muted-foreground hover:bg-muted/30'
              } ${draggedIndex === index ? 'opacity-40' : 'opacity-100'}`}
            >
              <div className="mr-2 flex items-center justify-center opacity-80 pointer-events-none">
                {getTabIcon(doc.type)}
              </div>
              <span className="truncate pr-1 pointer-events-none">
                {doc.name}
                {getExtension(doc.type)}
              </span>
              <div
                className="flex items-center justify-center p-0.5 rounded-sm transition-all ml-2 relative size-5"
                onClick={(e) => {
                  e.stopPropagation()
                  if (isModified) {
                    setTabToClose(tabId)
                  } else {
                    closeTab(tabId)
                  }
                }}
              >
                {/* Bolinha de Modificado (visível apenas quando não há hover e está modificado) */}
                {isModified ? (
                  <>
                    <div className="absolute inset-0 flex items-center justify-center group-hover:opacity-0 transition-opacity">
                      <div className="size-2 rounded-full bg-foreground/40" />
                    </div>
                    <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 hover:bg-muted/80 rounded-sm transition-opacity">
                      <Dismiss16Regular className="size-3" />
                    </div>
                  </>
                ) : (
                  <div className="opacity-0 group-hover:opacity-100 hover:bg-muted/80 rounded-sm p-0.5 transition-all">
                    <Dismiss16Regular className="size-3" />
                  </div>
                )}
              </div>
            </div>
          )
        })}
      </div>

      {/* Procedimentos */}
      {activeDoc.type !== 'ribbon' && (
        <div className="flex items-center border-b border-border bg-background/50 h-8 shrink-0">
          <div className="flex-1">
            <Select value={activeDoc.type}>
              <SelectTrigger className="h-full w-full border-none bg-transparent text-[11px] font-medium focus:ring-0 rounded-none shadow-none px-4">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={activeDoc.type} className="text-[11px]">
                  {activeDoc.type === 'excel'
                    ? 'Worksheet'
                    : activeDoc.type === 'form'
                      ? 'UserForm'
                      : activeDoc.type === 'class'
                        ? 'Class'
                        : 'General'}
                </SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="w-px h-full bg-border" />
          <div className="flex-1">
            <Select
              value={selectedProcedure}
              onValueChange={(val) => {
                if (val === '(Declarations)') {
                  navigateToLine(1, val)
                } else {
                  const proc = procedures.find((p) => p.name === val)
                  if (proc) navigateToLine(proc.line, proc.name)
                }
              }}
            >
              <SelectTrigger className="h-full w-full border-none bg-transparent text-[11px] font-medium focus:ring-0 rounded-none shadow-none px-4">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="(Declarations)" className="text-[11px]">
                  (Declarations)
                </SelectItem>
                {procedures.map((proc, idx) => (
                  <SelectItem key={idx} value={proc.name} className="text-[11px]">
                    {proc.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
      )}

      {/* Monaco Editor */}
      <div className="flex-1 overflow-hidden relative">
        <Editor
          key={activeDoc.id}
          height="100%"
          theme={theme === 'dark' ? 'vs-dark' : 'light'}
          language={activeDoc.type === 'ribbon' ? 'xml' : 'vba'}
          onMount={handleEditorMount}
          value={activeDoc?.content ?? ''}
          onChange={updateCode}
          loading={
            <div className="flex flex-col items-center justify-center h-full gap-3 text-muted-foreground">
              <ArrowSync20Regular className="animate-spin size-8 text-primary" />
              <span className="text-xs font-medium animate-pulse">Loading editor...</span>
            </div>
          }
          options={{
            minimap: {
              enabled: true,
              side: 'right',
              renderCharacters: false,
              maxColumn: 120
            },
            fontSize: 13,
            smoothScrolling: true,
            automaticLayout: true,
            fontFamily: "'Cascadia Code', 'Fira Code', Consolas, monospace",
            padding: { top: 12 },
            lineNumbersMinChars: 3,
            scrollBeyondLastLine: false,
            renderLineHighlight: 'all'
          }}
        />
      </div>
      <AlertDialog open={tabToClose !== null} onOpenChange={(open) => !open && setTabToClose(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Do you want to save the changes you made to{' '}
              {tabToClose && session.documents[tabToClose]
                ? `${session.documents[tabToClose].name}${getExtension(session.documents[tabToClose].type)}`
                : ''}
              ?
            </AlertDialogTitle>
            <AlertDialogDescription>
              Your changes will be lost if you don't save them.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => {
                if (tabToClose) {
                  closeTab(tabToClose)
                  setTabToClose(null)
                }
              }}
            >
              Don't save
            </AlertDialogAction>
            <Button
              onClick={() => {
                if (tabToClose && onSaveProject) {
                  onSaveProject().then(() => {
                    closeTab(tabToClose)
                    setTabToClose(null)
                  })
                }
              }}
            >
              Save
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
