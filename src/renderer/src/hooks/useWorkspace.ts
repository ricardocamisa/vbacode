import { useEffect, useMemo, useState, useCallback } from 'react'
import { vbaWorkspaceService } from '@renderer/features/vba/services/vba-workspace'
import type { FileSession, VbaDocumentMeta, VbaDocument } from '@renderer/features/vba/types'

const debounceMs = 900

export interface LogEntry {
  id: string
  timestamp: string
  message: string
  type: 'info' | 'error' | 'warning' | 'success'
}

export interface UseWorkspaceReturn {
  session: FileSession | null
  setSession: React.Dispatch<React.SetStateAction<FileSession | null>>
  activeDocId: string
  setActiveDocId: React.Dispatch<React.SetStateAction<string>>
  openTabIds: string[]
  setOpenTabIds: React.Dispatch<React.SetStateAction<string[]>>
  activeDoc: VbaDocument | null
  status: string
  allNodes: VbaDocumentMeta[]
  logs: LogEntry[]
  modifiedDocIds: string[]
  addLog: (message: string, type?: LogEntry['type']) => void
  clearLogs: () => void
  handleOpenWorkbook: (event: React.ChangeEvent<HTMLInputElement>) => Promise<void>
  openNode: (node: VbaDocumentMeta) => void
  closeTab: (id: string) => void
  updateCode: (value: string | undefined) => void
  createObject: (type: 'module' | 'class' | 'form') => void
  renameNode: (id: string, newName: string) => void
  saveProject: () => Promise<void>
  closeProject: () => void
}

export function useWorkspace(): UseWorkspaceReturn {
  const [session, setSession] = useState<FileSession | null>(null)
  const [activeDocId, setActiveDocId] = useState<string>('')
  const [openTabIds, setOpenTabIds] = useState<string[]>([])
  const [status, setStatus] = useState('Pronto')
  const [logs, setLogs] = useState<LogEntry[]>([])

  const activeDoc: VbaDocument | null = session?.documents[activeDocId] ?? null

  const addLog = useCallback((message: string, type: LogEntry['type'] = 'info') => {
    const entry: LogEntry = {
      id: crypto.randomUUID(),
      timestamp: new Date().toLocaleTimeString('pt-PT', { hour12: false }),
      message,
      type
    }
    setLogs((prev) => [entry, ...prev].slice(0, 100)) // Keep last 100 logs
  }, [])

  const clearLogs = useCallback(() => setLogs([]), [])

  // Calcula IDs modificados de forma declarativa baseado na versão > 1
  const modifiedDocIds = useMemo(() => {
    if (!session) return []
    return Object.values(session.documents)
      .filter((doc) => doc.version > 1)
      .map((doc) => doc.id)
  }, [session])

  useEffect(() => {
    if (!session || !activeDocId) return
    const timer = window.setTimeout(() => {
      vbaWorkspaceService.persistHistory(session)
      setStatus('Auto-save local concluido')
    }, debounceMs)
    return () => window.clearTimeout(timer)
  }, [session, activeDocId, activeDoc?.content])

  const allNodes = useMemo(() => {
    if (!session) return [] as VbaDocumentMeta[]
    return [
      ...session.project.excelObjects,
      ...session.project.modules,
      ...session.project.classes,
      ...session.project.forms
    ]
  }, [session])

  const handleOpenWorkbook = async (event: React.ChangeEvent<HTMLInputElement>): Promise<void> => {
    const file = event.target.files?.[0]
    if (!file) return

    setStatus('Extracting VBA structure...')
    addLog(`Opening file: ${(file as any).path || file.name}`, 'info')

    try {
      const next = await vbaWorkspaceService.parseOfficeFile(file)
      setSession(next)
      setOpenTabIds([]) // Reset tabs on new file

      const moduleCount =
        next.project.modules.length + next.project.classes.length + next.project.excelObjects.length
      const formCount = next.project.forms.length
      addLog(`${moduleCount} module(s) found, ${formCount} form(s).`, 'success')
      if (next.project.ribbon) addLog('RibbonX interface detected.', 'info')

      const firstDoc =
        next.project.modules[0] ??
        next.project.classes[0] ??
        next.project.forms[0] ??
        next.project.excelObjects[0]

      if (firstDoc) {
        const loaded = vbaWorkspaceService.ensureLoaded(next, firstDoc.id)
        if (loaded) {
          setSession({ ...next, documents: { ...next.documents, [loaded.id]: loaded } })
          setActiveDocId(loaded.id)
          setOpenTabIds([loaded.id])
          addLog(`Automatically opened: ${loaded.name}`, 'info')
        }
      }
      setStatus('VBA project loaded successfully')
    } catch (err) {
      setStatus('Error loading project')
      addLog(`Extraction error: ${err instanceof Error ? err.message : 'Unknown error'}`, 'error')
    }

    event.target.value = ''
  }

  const openNode = useCallback(
    (node: VbaDocumentMeta): void => {
      if (!session) return
      const loaded = vbaWorkspaceService.ensureLoaded(session, node.id)
      if (!loaded) return

      setSession((prev) => {
        if (!prev) return null
        return {
          ...prev,
          documents: { ...prev.documents, [loaded.id]: loaded }
        }
      })

      if (!openTabIds.includes(node.id)) {
        setOpenTabIds((prev) => [...prev, node.id])
      }

      setActiveDocId(node.id)
      setStatus(`Opened: ${node.name}`)
      addLog(`File opened: ${node.name}`, 'info')
    },
    [session, openTabIds, addLog]
  )

  const closeTab = useCallback(
    (id: string): void => {
      const nextTabs = openTabIds.filter((tabId) => tabId !== id)
      setOpenTabIds(nextTabs)

      if (activeDocId === id) {
        setActiveDocId(nextTabs.length > 0 ? nextTabs[nextTabs.length - 1] : '')
      }
    },
    [openTabIds, activeDocId]
  )

  const updateCode = useCallback(
    (value: string | undefined): void => {
      if (!session || !activeDocId || value === undefined) return
      const current = session.documents[activeDocId]
      if (current.content === value) return

      const nextDoc: VbaDocument = {
        ...current,
        content: value,
        version: (current.version || 1) + 1,
        updatedAt: Date.now()
      }

      setSession({
        ...session,
        documents: {
          ...session.documents,
          [activeDocId]: nextDoc
        }
      })
      setStatus('Pending changes')
    },
    [session, activeDocId]
  )

  const createObject = useCallback(
    (type: 'form' | 'module' | 'class'): void => {
      if (!session) return

      const group = type === 'module' ? 'modules' : type === 'class' ? 'classes' : 'forms'
      const count = session.project[group].length + 1
      const prefix = type === 'module' ? 'Module' : type === 'class' ? 'Class' : 'UserForm'
      const name = `${prefix}${count}`

      const next = vbaWorkspaceService.createDocument(session, type, name)
      setSession(next)

      // Abrir o novo objeto
      const newNode = next.project[group].find((n) => n.name === name)
      if (newNode) {
        openNode(newNode)
      }

      addLog(`New object created: ${name}`, 'success')
    },
    [session, openNode, addLog]
  )

  const renameNode = useCallback(
    (id: string, newName: string): void => {
      if (!session) return
      const next = vbaWorkspaceService.renameDocument(session, id, newName)
      setSession(next)
      addLog(`Object renamed to: ${newName}`, 'info')
    },
    [session, addLog]
  )

  const saveProject = useCallback(async (): Promise<void> => {
    if (!session) return

    try {
      setStatus('Saving changes to the original file...')
      const next = await vbaWorkspaceService.saveProject(session)
      
      setOpenTabIds((prev) => {
        const newTabs: string[] = []
        for (const oldId of prev) {
          const oldDoc = session.documents[oldId]
          if (!oldDoc) continue
          const newDoc = Object.values(next.documents).find(d => d.name === oldDoc.name && d.type === oldDoc.type)
          if (newDoc) newTabs.push(newDoc.id)
        }
        return newTabs
      })

      setActiveDocId((prev) => {
        const oldDoc = session.documents[prev]
        if (!oldDoc) return ''
        const newDoc = Object.values(next.documents).find(d => d.name === oldDoc.name && d.type === oldDoc.type)
        return newDoc ? newDoc.id : ''
      })

      setSession(next)
      addLog('Changes saved successfully to the original file', 'success')
      setStatus('All changes saved')
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unknown save error'
      addLog(`Save error: ${message}`, 'error')
      setStatus('Error saving file')
    }
  }, [session, addLog])

  const closeProject = useCallback(() => {
    setSession(null)
    setActiveDocId('')
    setOpenTabIds([])
    setStatus('Pronto')
    addLog('Projeto fechado', 'info')
  }, [addLog])

  return {
    session,
    setSession,
    activeDocId,
    setActiveDocId,
    openTabIds,
    setOpenTabIds,
    activeDoc,
    status,
    allNodes,
    logs,
    modifiedDocIds,
    addLog,
    clearLogs,
    handleOpenWorkbook,
    openNode,
    closeTab,
    updateCode,
    createObject,
    renameNode,
    saveProject,
    closeProject
  }
}
