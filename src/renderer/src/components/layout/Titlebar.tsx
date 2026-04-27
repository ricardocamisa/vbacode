import React, { useEffect, useState } from 'react'
import {
  Dismiss20Regular,
  Subtract20Regular,
  PanelLeft20Regular,
  PanelBottom20Regular,
  PanelRight20Regular,
  PanelLeft20Filled,
  PanelBottom20Filled,
  PanelRight20Filled,
  WeatherMoon20Regular,
  WeatherSunny20Regular
} from '@fluentui/react-icons'
import { IconMaximize, IconRestore } from '@tabler/icons-react'
import { useTheme } from 'next-themes'
import { Input } from '@renderer/components/ui/input'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger
} from '@renderer/components/ui/dropdown-menu'
import logo from '@renderer/assets/logo.png'
import { Button } from '../ui/button'
import type { FileSession } from '@renderer/features/vba/types'

interface TitlebarProps {
  status: string
  onOpenCommand: () => void
  onFileChange: (event: React.ChangeEvent<HTMLInputElement>) => Promise<void>
  fileInputRef?: React.RefObject<HTMLInputElement | null>

  // Layout Controls
  isExplorerOpen: boolean
  toggleExplorer: () => void
  isConsoleOpen: boolean
  toggleConsole: () => void
  isAiOpen: boolean
  toggleAi: () => void
  onSaveProject: () => void | Promise<void>
  onCloseProject: () => void
  session: FileSession | null
}

export function Titlebar({
  onOpenCommand,
  onFileChange,
  fileInputRef,
  isExplorerOpen,
  toggleExplorer,
  isConsoleOpen,
  toggleConsole,
  isAiOpen,
  toggleAi,
  onSaveProject,
  onCloseProject,
  session
}: TitlebarProps): React.JSX.Element {
  const [isWindowMaximized, setIsWindowMaximized] = useState(false)
  const { resolvedTheme, setTheme } = useTheme()

  useEffect(() => {
    window.api.window
      .isMaximized()
      .then(setIsWindowMaximized)
      .catch(() => undefined)
    const unsubscribe = window.api.window.subscribeWindowState((nextState) => {
      setIsWindowMaximized(nextState)
    })
    return () => unsubscribe()
  }, [])

  useEffect(() => {
    if (window.api.platform !== 'win32') {
      return
    }

    window.api.window.setOverlayTheme(resolvedTheme === 'light' ? 'light' : 'dark')
  }, [resolvedTheme])

  return (
    <div
      className="grid h-10 grid-cols-[1fr_auto_1fr] items-center border-b border-border/80 bg-background pl-2 text-[11px] text-muted-foreground transition-colors duration-300"
      style={{ WebkitAppRegion: 'drag' } as React.CSSProperties}
    >
      <div className="flex items-center gap-1">
        <div
          className="flex items-center gap-1"
          style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}
        >
          {/* Logo */}
          <img
            src={logo}
            alt="Logo"
            className="w-5 h-5 ml-1 mr-2 object-contain pointer-events-none"
          />

          {/* File Menu Dropdown */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button className="px-2 py-1 text-[13px] hover:bg-muted hover:text-foreground rounded-lg transition-colors cursor-default outline-none font-medium">
                File
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-56 font-sans">
              <DropdownMenuItem onClick={onOpenCommand}>
                Global Search
                <DropdownMenuShortcut>Ctrl+K</DropdownMenuShortcut>
              </DropdownMenuItem>
              <DropdownMenuItem asChild>
                <label htmlFor="workbook-input" className="cursor-pointer flex items-center w-full">
                  Open File...
                  <DropdownMenuShortcut>Ctrl+O</DropdownMenuShortcut>
                </label>
              </DropdownMenuItem>
              <DropdownMenuItem onClick={onCloseProject}>Close Project</DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem disabled={!session} onClick={onSaveProject}>
                Save
                <DropdownMenuShortcut>Ctrl+S</DropdownMenuShortcut>
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={() => window.api.window.close()}>
                Exit
                <DropdownMenuShortcut>Alt+F4</DropdownMenuShortcut>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>

          <Button
            variant="ghost"
            className="px-2 py-1 text-[13px] hover:bg-muted hover:text-foreground rounded-lg transition-colors cursor-default outline-none"
          >
            Edit
          </Button>
          <Button
            variant="ghost"
            className="px-2 py-1 text-[13px] hover:bg-muted hover:text-foreground rounded-lg transition-colors cursor-default outline-none"
          >
            Selection
          </Button>
          <Button
            variant="ghost"
            className="px-2 py-1 text-[13px] hover:bg-muted hover:text-foreground rounded-lg transition-colors cursor-default outline-none"
          >
            View
          </Button>

          <Input
            id="workbook-input"
            ref={fileInputRef}
            className="hidden"
            type="file"
            accept=".xlsm,.xlam"
            onChange={onFileChange}
          />
        </div>
      </div>

      {/* Center Branding */}
      <div className="flex items-center gap-2 justify-center pointer-events-none">
        <div className="text-foreground font-black tracking-[0.2em] text-[14px] pointer-events-none select-none">
          VBACODE
        </div>
      </div>

      {/* Right Section */}
      <div className="flex items-center justify-self-end h-full">
        <div
          className="flex items-center gap-0.5 border-r border-border/50 pr-2 mr-2"
          style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}
        >
          {/* Theme Toggle */}
          <button
            onClick={() => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')}
            className="p-1.5 rounded-md hover:bg-muted text-muted-foreground hover:text-foreground transition-all"
            title="Change Theme"
          >
            {resolvedTheme === 'dark' ? (
              <WeatherSunny20Regular className="size-4" />
            ) : (
              <WeatherMoon20Regular className="size-4" />
            )}
          </button>

          {/* Layout Controls (Now on the Right) */}
          <button
            onClick={toggleExplorer}
            className={`p-1.5 rounded-md transition-all ${isExplorerOpen ? 'text-primary bg-primary/10' : 'hover:bg-muted text-muted-foreground'}`}
            title="Toggle Sidebar"
          >
            {isExplorerOpen ? (
              <PanelLeft20Filled className="size-4" />
            ) : (
              <PanelLeft20Regular className="size-4" />
            )}
          </button>
          <button
            onClick={toggleConsole}
            className={`p-1.5 rounded-md transition-all ${isConsoleOpen ? 'text-primary bg-primary/10' : 'hover:bg-muted text-muted-foreground'}`}
            title="Toggle Console"
          >
            {isConsoleOpen ? (
              <PanelBottom20Filled className="size-4" />
            ) : (
              <PanelBottom20Regular className="size-4" />
            )}
          </button>
          <button
            onClick={toggleAi}
            className={`p-1.5 rounded-md transition-all ${isAiOpen ? 'text-primary bg-primary/10' : 'hover:bg-muted text-muted-foreground'}`}
            title="Toggle AI Chat"
          >
            {isAiOpen ? (
              <PanelRight20Filled className="size-4" />
            ) : (
              <PanelRight20Regular className="size-4" />
            )}
          </button>
        </div>

        {window.api.platform === 'win32' ? (
          <div
            className="w-33.75 h-full flex items-center justify-end gap-0.5"
            style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}
          />
        ) : (
          <div
            className="flex items-center h-full"
            style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}
          >
            <button
              type="button"
              className="flex h-10 w-11 items-center justify-center text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
              onClick={() => window.api.window.minimize()}
            >
              <Subtract20Regular className="size-4" />
            </button>
            <button
              type="button"
              className="flex h-10 w-11 items-center justify-center text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
              onClick={() => window.api.window.toggleMaximize()}
            >
              {isWindowMaximized ? <IconRestore size={16} /> : <IconMaximize size={16} />}
            </button>
            <button
              type="button"
              className="flex h-10 w-11 ml-0 items-center justify-center text-muted-foreground hover:bg-[#c42b1c] hover:text-white transition-colors"
              onClick={() => window.api.window.close()}
            >
              <Dismiss20Regular className="size-4" />
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
