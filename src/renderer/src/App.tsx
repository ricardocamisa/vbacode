import React, { useEffect, useRef, useState } from 'react'
import { TooltipProvider } from '@renderer/components/ui/tooltip'
import {
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup
} from '@renderer/components/ui/resizable'
import type { Layout, PanelImperativeHandle, PanelSize } from 'react-resizable-panels'

import { useWorkspace } from '@renderer/hooks/useWorkspace'
import { useAiAssistant } from '@renderer/hooks/useAiAssistant'

import { Titlebar } from '@renderer/components/layout/Titlebar'
import { CommandMenu } from '@renderer/components/layout/CommandMenu'
import { ActivityBar } from '@renderer/components/layout/ActivityBar'

import { SidebarTree } from '@renderer/components/vba/SidebarTree'
import { EditorArea } from '@renderer/components/vba/EditorArea'
import { AiChatSidebar } from '@renderer/components/ai/AiChatSidebar'
import { LogConsole } from '@renderer/components/vba/LogConsole'

const PANEL_DEFAULT_SIZES = {
  explorer: 200,
  editor: 53,
  ai: 180,
  console: 2,
  workspace: 80
}

function App(): React.JSX.Element {
  const workspace = useWorkspace()

  // Global Keyboard Shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent): void => {
      // Ctrl+S ou Cmd+S
      if ((e.ctrlKey || e.metaKey) && e.key === 's') {
        e.preventDefault()
        if (workspace.session) {
          workspace.saveProject()
        }
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [workspace.session, workspace.saveProject])
  const [commandOpen, setCommandOpen] = useState(false)
  const [isExplorerOpen, setIsExplorerOpen] = useState(true)
  const [isConsoleOpen, setIsConsoleOpen] = useState(true)
  const [isAiOpen, setIsAiOpen] = useState(true)
  const explorerPanelRef = useRef<PanelImperativeHandle | null>(null)
  const aiPanelRef = useRef<PanelImperativeHandle | null>(null)
  const consolePanelRef = useRef<PanelImperativeHandle | null>(null)

  const [layout, setLayout] = useState<
    Pick<typeof PANEL_DEFAULT_SIZES, 'explorer' | 'editor' | 'ai'>
  >(() => {
    const saved = localStorage.getItem('layout')
    if (!saved) {
      return {
        explorer: PANEL_DEFAULT_SIZES.explorer,
        editor: PANEL_DEFAULT_SIZES.editor,
        ai: PANEL_DEFAULT_SIZES.ai
      }
    }

    try {
      return JSON.parse(saved) as Pick<typeof PANEL_DEFAULT_SIZES, 'explorer' | 'editor' | 'ai'>
    } catch {
      return {
        explorer: PANEL_DEFAULT_SIZES.explorer,
        editor: PANEL_DEFAULT_SIZES.editor,
        ai: PANEL_DEFAULT_SIZES.ai
      }
    }
  })

  const aiAssistant = useAiAssistant({
    session: workspace.session,
    activeDocId: workspace.activeDocId,
    activeDoc: workspace.activeDoc,
    setSession: workspace.setSession,
    setActiveDocId: workspace.setActiveDocId
  })

  const handleLayoutChange = (nextLayout: Layout): void => {
    const explorer = nextLayout.explorer
    const editor = nextLayout.editor
    const ai = nextLayout.ai

    if (typeof explorer !== 'number' || typeof editor !== 'number' || typeof ai !== 'number') {
      return
    }

    const persistedLayout = { explorer, editor, ai }
    setLayout(persistedLayout)
    localStorage.setItem('layout', JSON.stringify(persistedLayout))
  }

  const syncCollapsedState =
    (setOpen: React.Dispatch<React.SetStateAction<boolean>>) =>
    (size: PanelSize): void => {
      setOpen(size.asPercentage > 0)
    }

  const horizontalDefaultLayout: Layout = {
    explorer: layout.explorer,
    editor: layout.editor,
    ai: layout.ai
  }

  const resetPanelToDefaultSize = (panel: PanelImperativeHandle, defaultSize: number): void => {
    panel.resize(defaultSize)
    panel.expand()
  }

  useEffect(() => {
    const panel = explorerPanelRef.current
    if (!panel) {
      return
    }

    if (isExplorerOpen) {
      resetPanelToDefaultSize(panel, PANEL_DEFAULT_SIZES.explorer)
    } else {
      panel.collapse()
    }
  }, [isExplorerOpen])

  useEffect(() => {
    const panel = aiPanelRef.current
    if (!panel) {
      return
    }

    if (isAiOpen) {
      resetPanelToDefaultSize(panel, PANEL_DEFAULT_SIZES.ai)
    } else {
      panel.collapse()
    }
  }, [isAiOpen])

  useEffect(() => {
    const panel = consolePanelRef.current
    if (!panel) {
      return
    }

    if (isConsoleOpen) {
      resetPanelToDefaultSize(panel, PANEL_DEFAULT_SIZES.console)
    } else {
      panel.collapse()
    }
  }, [isConsoleOpen])

  const triggerFileSelect = (): void => {
    workspace.handleOpenDialog()
  }


  return (
    <TooltipProvider delayDuration={150}>
      <div className="flex h-screen w-screen flex-col overflow-hidden bg-background text-foreground font-sans selection:bg-primary/30">
        <Titlebar
          status={workspace.status}
          onOpenCommand={() => setCommandOpen(true)}
          onFileOpen={workspace.handleOpenDialog}
          isExplorerOpen={isExplorerOpen}
          toggleExplorer={() => setIsExplorerOpen((current) => !current)}
          isConsoleOpen={isConsoleOpen}
          toggleConsole={() => setIsConsoleOpen((current) => !current)}
          isAiOpen={isAiOpen}
          toggleAi={() => setIsAiOpen((current) => !current)}
          onSaveProject={workspace.saveProject}
          onCloseProject={workspace.closeProject}
          session={workspace.session}
        />

        <div className="flex flex-1 overflow-hidden">
          <ActivityBar
            isExplorerOpen={isExplorerOpen}
            toggleExplorer={() => setIsExplorerOpen((current) => !current)}
          />

          <div className="flex-1 overflow-hidden">
            <ResizablePanelGroup orientation="vertical">
              <ResizablePanel defaultSize={PANEL_DEFAULT_SIZES.workspace} minSize={30}>
                <ResizablePanelGroup
                  orientation="horizontal"
                  onLayoutChanged={handleLayoutChange}
                  defaultLayout={horizontalDefaultLayout}
                >
                  <ResizablePanel
                    id="explorer"
                    panelRef={explorerPanelRef}
                    defaultSize={layout.explorer}
                    minSize={18}
                    collapsedSize={0}
                    collapsible
                    onResize={syncCollapsedState(setIsExplorerOpen)}
                  >
                    <SidebarTree
                      session={workspace.session}
                      activeDocId={workspace.activeDocId}
                      onOpenNode={workspace.openNode}
                      onSelectFile={triggerFileSelect}
                      onAddNode={workspace.createObject}
                      onRenameNode={workspace.renameNode}
                    />
                  </ResizablePanel>
                  <ResizableHandle className="bg-border/60 hover:bg-primary/40" />

                  <ResizablePanel id="editor" defaultSize={layout.editor} minSize={50}>
                    <EditorArea
                      session={workspace.session}
                      activeDoc={workspace.activeDoc}
                      openTabIds={workspace.openTabIds}
                      setOpenTabIds={workspace.setOpenTabIds}
                      setActiveDocId={workspace.setActiveDocId}
                      updateCode={workspace.updateCode}
                      closeTab={workspace.closeTab}
                      onSaveProject={workspace.saveProject}
                      onSelectFile={triggerFileSelect}
                      onCreateObject={workspace.createObject}
                      modifiedDocIds={workspace.modifiedDocIds}
                    />
                  </ResizablePanel>

                  <ResizableHandle className="bg-border/60 hover:bg-primary/40" />
                  <ResizablePanel
                    id="ai"
                    panelRef={aiPanelRef}
                    defaultSize={layout.ai}
                    minSize={15}
                    collapsible
                    collapsedSize={0}
                    onResize={syncCollapsedState(setIsAiOpen)}
                  >
                    <AiChatSidebar
                      chatInput={aiAssistant.chatInput}
                      setChatInput={aiAssistant.setChatInput}
                      chatHistory={aiAssistant.chatHistory}
                      isAsking={aiAssistant.isAsking}
                      contextFiles={aiAssistant.contextFiles}
                      allNodes={workspace.allNodes}
                      sendPrompt={aiAssistant.sendPrompt}
                      runQuickAction={aiAssistant.runQuickAction}
                      addFileToContext={aiAssistant.addFileToContext}
                      removeFileFromContext={aiAssistant.removeFileFromContext}
                    />


                  </ResizablePanel>
                </ResizablePanelGroup>
              </ResizablePanel>

              <ResizableHandle className="bg-border/60 hover:bg-primary/40" />
              <ResizablePanel
                panelRef={consolePanelRef}
                defaultSize={20}
                minSize={5}
                collapsible
                collapsedSize={0}
                onResize={syncCollapsedState(setIsConsoleOpen)}
              >
                <LogConsole
                  logs={workspace.logs}
                  onClear={workspace.clearLogs}
                  isCollapsed={!isConsoleOpen}
                  onToggleCollapse={() => setIsConsoleOpen(false)}
                />
              </ResizablePanel>
            </ResizablePanelGroup>
          </div>
        </div>

        <CommandMenu
          open={commandOpen}
          setOpen={setCommandOpen}
          nodes={workspace.allNodes}
          onOpenNode={workspace.openNode}
        />
      </div>
    </TooltipProvider>
  )
}

export default App
