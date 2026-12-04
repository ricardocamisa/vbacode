import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode
} from 'react'
import type { OpenProjectResult, SaveModulePayload, SaveProjectResult } from '../../../shared/api'
import { analyzeProject } from '../../../core/vba/analysis/analyzer'
import type { Diagnostic } from '../../../core/vba/analysis/diagnostics'
import { formatModule } from '../../../core/vba/analysis/formatter'
import {
  createModule as buildModule,
  exportModuleText,
  moduleFileName,
  renameModule as renameVbaModule,
  validateModuleName
} from '../../../core/vba/project'
import { type ModuleKind, type VbaModule, type VbaProject } from '../../../core/vba/model'
import {
  buildRibbonXml,
  createEmptyRibbon,
  generateCallbackBlock,
  parseRibbonXml,
  type RibbonDefinition
} from '../../../core/vba/ribbon'

export interface Notification {
  id: number
  kind: 'info' | 'success' | 'error'
  text: string
}

export interface RevealRequest {
  moduleId: string
  line: number
  column: number
  nonce: number
}

interface ProjectStateValue {
  status: 'empty' | 'loading' | 'ready' | 'error'
  path: string | null
  fileName: string | null
  project: VbaProject | null
  readMs: number | null
  saveMs: number | null
  warnings: string[]
  error: string | null
  activeId: string | null
  openIds: string[]
  dirty: Set<string>
  pendingChanges: number
  diagnostics: Map<string, Diagnostic[]>
  analysisMs: number | null
  ribbonDefinition: RibbonDefinition | null
  ribbonDirty: boolean
  notification: Notification | null
  reveal: RevealRequest | null
  runtimeLog: string[]
  appendRuntimeLog: (line: string) => void
  busy: boolean
  open: () => Promise<void>
  openPath: (path: string) => Promise<void>
  restoreBackup: (path: string) => Promise<void>
  save: (saveAs?: boolean) => Promise<boolean>
  closeProject: () => Promise<void>
  setActive: (id: string) => void
  closeTab: (id: string) => void
  updateContent: (id: string, content: string) => void
  createNewModule: (kind: ModuleKind) => void
  createModuleFromTemplate: (name: string, content: string, kind: 'module' | 'class') => void
  rename: (id: string, name: string) => void
  remove: (id: string) => void
  importModules: () => Promise<void>
  exportActive: () => Promise<void>
  exportAll: () => Promise<void>
  exportAddin: () => Promise<void>
  formatActive: () => void
  revealDiagnostic: (moduleId: string, line: number, column: number) => void
  updateRibbon: (definition: RibbonDefinition) => void
  createRibbon: () => void
  generateRibbonCallbacks: (definition: RibbonDefinition) => void
  dismissNotification: () => void
}

const ProjectContext = createContext<ProjectStateValue | null>(null)

function tabStorageKey(path: string): string {
  return `vbacode.tabs:${path}`
}

function readTabs(path: string): { openIds: string[]; activeId: string | null } | null {
  try {
    const raw = localStorage.getItem(tabStorageKey(path))
    if (!raw) return null
    return JSON.parse(raw) as { openIds: string[]; activeId: string | null }
  } catch {
    return null
  }
}

function readRibbonDefinition(project: VbaProject | null): RibbonDefinition | null {
  if (!project?.ribbon?.content) return null
  try {
    return parseRibbonXml(project.ribbon.content, project.ribbon.sourceStreamPath)
  } catch (reason) {
    return {
      schema: '2006',
      tabs: [],
      managed: false,
      unsupported: [
        `O customUI.xml existente não pôde ser interpretado: ${
          reason instanceof Error ? reason.message : 'XML inválido'
        }`
      ],
      rawXml: project.ribbon.content,
      sourcePath: project.ribbon.sourceStreamPath
    }
  }
}

export function useProjectState(): ProjectStateValue {
  const [status, setStatus] = useState<ProjectStateValue['status']>('empty')
  const [path, setPath] = useState<string | null>(null)
  const [fileName, setFileName] = useState<string | null>(null)
  const [project, setProject] = useState<VbaProject | null>(null)
  const [readMs, setReadMs] = useState<number | null>(null)
  const [saveMs, setSaveMs] = useState<number | null>(null)
  const [warnings, setWarnings] = useState<string[]>([])
  const [error, setError] = useState<string | null>(null)
  const [activeId, setActiveId] = useState<string | null>(null)
  const [openIds, setOpenIds] = useState<string[]>([])
  const [dirty, setDirty] = useState<Set<string>>(new Set())
  const [renamed, setRenamed] = useState<Map<string, string>>(new Map())
  const [deletedModules, setDeletedModules] = useState<VbaModule[]>([])
  const [diagnostics, setDiagnostics] = useState<Map<string, Diagnostic[]>>(new Map())
  const [analysisMs, setAnalysisMs] = useState<number | null>(null)
  const [ribbonDefinition, setRibbonDefinition] = useState<RibbonDefinition | null>(null)
  const [ribbonDirty, setRibbonDirty] = useState(false)
  const [notification, setNotification] = useState<Notification | null>(null)
  const [reveal, setReveal] = useState<RevealRequest | null>(null)
  const [runtimeLog, setRuntimeLog] = useState<string[]>([])
  const [busy, setBusy] = useState(false)

  const projectRef = useRef<VbaProject | null>(null)
  const dirtyRef = useRef(dirty)
  const renamedRef = useRef(renamed)
  const deletedRef = useRef(deletedModules)
  const ribbonDirtyRef = useRef(ribbonDirty)

  useEffect(() => {
    projectRef.current = project
    dirtyRef.current = dirty
    renamedRef.current = renamed
    deletedRef.current = deletedModules
    ribbonDirtyRef.current = ribbonDirty
  }, [project, dirty, renamed, deletedModules, ribbonDirty])

  const hasUnsavedChanges = (): boolean =>
    dirtyRef.current.size > 0 || deletedRef.current.length > 0 || ribbonDirtyRef.current

  const notify = (kind: Notification['kind'], text: string): void => {
    const entry = { id: Date.now(), kind, text }
    setNotification(entry)
    window.setTimeout(() => {
      setNotification((current) => (current?.id === entry.id ? null : current))
    }, 5000)
  }

  const appendRuntimeLog = useCallback((line: string): void => {
    const stamp = new Date().toLocaleTimeString('pt-PT', { hour12: false })
    setRuntimeLog((current) => [...current, `${stamp} ${line}`].slice(-80))
  }, [])

  useEffect(() => {
    if (!project) return
    const timer = window.setTimeout(() => {
      const started = performance.now()
      const results = analyzeProject(
        project.modules.map((module) => ({
          id: module.id,
          name: module.name,
          content: module.content
        }))
      )
      const map = new Map<string, Diagnostic[]>()
      for (const module of project.modules) {
        map.set(module.id, results.get(module.id) ?? [])
      }
      setDiagnostics(map)
      setAnalysisMs(Math.round((performance.now() - started) * 10) / 10)
    }, 500)
    return () => window.clearTimeout(timer)
  }, [project])

  useEffect(() => {
    if (!path) return
    localStorage.setItem(tabStorageKey(path), JSON.stringify({ openIds, activeId }))
  }, [path, openIds, activeId])

  const applyOpenResult = (result: OpenProjectResult): void => {
    setPath(result.path)
    setFileName(result.fileName)
    setProject(result.project)
    setReadMs(result.readMs)
    setWarnings(result.warnings)
    setError(null)
    setStatus('ready')
    setDirty(new Set())
    setRenamed(new Map())
    setDeletedModules([])
    setDiagnostics(new Map())
    setRibbonDefinition(readRibbonDefinition(result.project))
    setRibbonDirty(false)

    const stored = readTabs(result.path)
    const available = new Set(result.project.modules.map((module) => module.id))
    const restored = stored?.openIds.filter((id) => available.has(id)) ?? []
    const initialOpen =
      restored.length > 0
        ? restored
        : [
            result.project.modules.find((module) => module.kind === 'module')?.id ??
              result.project.modules[0]?.id
          ].filter((id): id is string => typeof id === 'string')
    const initialActive =
      stored?.activeId && available.has(stored.activeId)
        ? stored.activeId
        : (initialOpen[0] ?? null)
    setOpenIds(initialOpen)
    setActiveId(initialActive)
  }

  const open = async (): Promise<void> => {
    if (
      hasUnsavedChanges() &&
      !window.confirm('Existem alterações por guardar. Abrir outro projecto?')
    )
      return
    setBusy(true)
    try {
      const result = await window.api.project.open()
      if (result) applyOpenResult(result)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Falha ao abrir o projecto.')
      setStatus('error')
    } finally {
      setBusy(false)
    }
  }

  const openPath = async (target: string): Promise<void> => {
    if (
      hasUnsavedChanges() &&
      !window.confirm('Existem alterações por guardar. Abrir outro projecto?')
    )
      return
    setBusy(true)
    try {
      const result = await window.api.project.openPath(target)
      applyOpenResult(result)
    } catch (reason) {
      notify('error', reason instanceof Error ? reason.message : 'Falha ao abrir o projecto.')
    } finally {
      setBusy(false)
    }
  }

  const restoreBackup = async (target: string): Promise<void> => {
    if (
      hasUnsavedChanges() &&
      !window.confirm('Existem alterações por guardar. Restaurar uma versão anterior?')
    )
      return
    setBusy(true)
    try {
      const result = await window.api.project.restoreBackup(target)
      applyOpenResult(result)
      notify('info', 'Versão anterior restaurada. O ficheiro actual foi copiado para backups.')
    } catch (reason) {
      notify('error', reason instanceof Error ? reason.message : 'Falha ao restaurar a versão.')
    } finally {
      setBusy(false)
    }
  }

  const save = async (saveAs = false): Promise<boolean> => {
    const current = projectRef.current
    if (!current) return false
    if (
      dirtyRef.current.size === 0 &&
      deletedRef.current.length === 0 &&
      !ribbonDirtyRef.current &&
      !saveAs
    ) {
      notify('info', 'Não há alterações para guardar.')
      return true
    }
    setBusy(true)
    try {
      const modules: SaveModulePayload[] = current.modules
        .filter((module) => dirtyRef.current.has(module.id) || module.isNew)
        .map((module) => ({
          id: module.id,
          name: module.name,
          streamName: module.streamName,
          kind: module.kind,
          content: module.content,
          attributes: module.attributes,
          isNew: module.isNew,
          renamedFrom: renamedRef.current.get(module.id)
        }))
      const ribbon =
        ribbonDirtyRef.current && ribbonDefinition
          ? {
              xml: buildRibbonXml(ribbonDefinition),
              path: current.ribbon?.sourceStreamPath ?? ribbonDefinition.sourcePath
            }
          : undefined
      const result: SaveProjectResult = await window.api.project.save({
        path: path ?? undefined,
        modules,
        deleted: deletedRef.current.map((module) => ({
          id: module.id,
          name: module.name,
          streamName: module.streamName,
          kind: module.kind,
          sourceStreamPath: module.sourceStreamPath
        })),
        ribbon,
        saveAs
      })
      const reloaded = result.project
      const nameMap = new Map(reloaded.modules.map((module) => [module.name.toLowerCase(), module]))
      setProject(reloaded)
      setPath(result.path)
      setFileName(result.fileName)
      setSaveMs(result.saveMs)
      setDirty(new Set())
      setRenamed(new Map())
      setDeletedModules([])
      setRibbonDefinition(readRibbonDefinition(reloaded))
      setRibbonDirty(false)
      setWarnings(result.warnings)
      setOpenIds((previous) =>
        previous.map((id) => {
          const module = current.modules.find((item) => item.id === id)
          if (!module) return id
          const match = nameMap.get(module.name.toLowerCase())
          return match ? match.id : id
        })
      )
      setActiveId((previous) => {
        if (!previous) return previous
        const module = current.modules.find((item) => item.id === previous)
        if (!module) return previous
        return nameMap.get(module.name.toLowerCase())?.id ?? previous
      })
      notify(
        'success',
        `Guardado ${result.fileName} (${(result.bytes / 1024).toFixed(1)} KB, ${result.saveMs} ms)${
          result.backupPath ? ' — backup criado' : ''
        }`
      )
      return true
    } catch (reason) {
      notify('error', reason instanceof Error ? reason.message : 'Falha ao guardar o projecto.')
      return false
    } finally {
      setBusy(false)
    }
  }

  const closeProject = async (): Promise<void> => {
    if (
      hasUnsavedChanges() &&
      !window.confirm('Existem alterações por guardar. Fechar mesmo assim?')
    )
      return
    await window.api.project.close()
    setProject(null)
    setPath(null)
    setFileName(null)
    setOpenIds([])
    setActiveId(null)
    setDirty(new Set())
    setDeletedModules([])
    setDiagnostics(new Map())
    setRibbonDefinition(null)
    setRibbonDirty(false)
    setStatus('empty')
  }

  const setActive = (id: string): void => {
    setActiveId(id)
    setOpenIds((previous) => (previous.includes(id) ? previous : [...previous, id]))
  }

  const closeTab = (id: string): void => {
    setOpenIds((previous) => {
      const next = previous.filter((item) => item !== id)
      setActiveId((current) => (current === id ? (next[next.length - 1] ?? null) : current))
      return next
    })
  }

  const updateContent = (id: string, content: string): void => {
    setProject((current) => {
      if (!current) return current
      return {
        ...current,
        modules: current.modules.map((module) =>
          module.id === id ? { ...module, content } : module
        )
      }
    })
    setDirty((previous) => {
      if (previous.has(id)) return previous
      const next = new Set(previous)
      next.add(id)
      return next
    })
  }

  const createNewModule = (kind: ModuleKind): void => {
    const current = projectRef.current
    if (!current) {
      notify('error', 'Abra um projecto antes de criar módulos.')
      return
    }
    try {
      const module = buildModule(current, kind)
      setProject({ ...current, modules: [...current.modules, module] })
      setDirty((previous) => new Set(previous).add(module.id))
      setOpenIds((previous) => [...previous, module.id])
      setActiveId(module.id)
      notify('info', `Módulo ${module.name} criado (será gravado no próximo Guardar).`)
    } catch (reason) {
      notify('error', reason instanceof Error ? reason.message : 'Falha ao criar o módulo.')
    }
  }

  const createModuleFromTemplate = (
    name: string,
    content: string,
    kind: 'module' | 'class'
  ): void => {
    const current = projectRef.current
    if (!current) {
      notify('error', 'Abra um projecto antes de criar módulos.')
      return
    }
    try {
      const module = buildModule(current, kind, name)
      const created: VbaModule = { ...module, content }
      setProject({ ...current, modules: [...current.modules, created] })
      setDirty((previous) => new Set(previous).add(created.id))
      setOpenIds((previous) => [...previous, created.id])
      setActiveId(created.id)
      notify('success', `Módulo ${created.name} criado a partir do template.`)
    } catch (reason) {
      notify('error', reason instanceof Error ? reason.message : 'Falha ao criar o módulo.')
    }
  }

  const rename = (id: string, name: string): void => {
    const current = projectRef.current
    if (!current) return
    const module = current.modules.find((item) => item.id === id)
    if (!module) return
    if (module.kind === 'document' || module.kind === 'ribbon') {
      notify(
        'error',
        'O nome de um módulo de documento está ligado ao livro e não pode ser alterado aqui.'
      )
      return
    }
    const validation = validateModuleName(current, name, id)
    if (validation) {
      notify('error', validation)
      return
    }
    const nextModule = renameVbaModule(module, name.trim())
    if (module.isNew) nextModule.streamName = nextModule.name
    setProject({
      ...current,
      modules: current.modules.map((item) => (item.id === id ? nextModule : item))
    })
    if (!module.isNew) {
      const originalName = renamedRef.current.get(id) ?? module.name
      setRenamed((previous) => new Map(previous).set(nextModule.id, originalName))
    }
    setDirty((previous) => new Set(previous).add(nextModule.id))
    setOpenIds((previous) => previous.map((item) => (item === id ? nextModule.id : item)))
    setActiveId((previous) => (previous === id ? nextModule.id : previous))
    setDiagnostics((previous) => {
      const next = new Map(previous)
      const diags = next.get(id)
      if (diags) {
        next.delete(id)
        next.set(nextModule.id, diags)
      }
      return next
    })
  }

  const remove = (id: string): void => {
    const current = projectRef.current
    if (!current) return
    const module = current.modules.find((item) => item.id === id)
    if (!module) return
    if (module.kind === 'document' || module.kind === 'ribbon') {
      notify(
        'error',
        'Módulos de documento e Ribbon não podem ser eliminados sem danificar o livro.'
      )
      return
    }
    if (
      !window.confirm(
        `Eliminar o módulo ${module.name}? A eliminação será escrita no ficheiro ao guardar.`
      )
    )
      return
    const originalName = renamedRef.current.get(id) ?? module.name
    if (!module.isNew) {
      setDeletedModules((previous) => [...previous, { ...module, name: originalName }])
    }
    const remaining = current.modules.filter((item) => item.id !== id)
    setProject({ ...current, modules: remaining })
    setOpenIds((previous) => previous.filter((item) => item !== id))
    setDirty((previous) => {
      const next = new Set(previous)
      next.delete(id)
      return next
    })
    setActiveId((previous) => {
      if (previous !== id) return previous
      return remaining[0]?.id ?? null
    })
  }

  const importModules = async (): Promise<void> => {
    const current = projectRef.current
    if (!current) {
      notify('error', 'Abra um projecto antes de importar módulos.')
      return
    }
    try {
      const result = await window.api.modules.import()
      if (result.modules.length === 0) return
      const additions: VbaModule[] = []
      const taken = new Set(current.modules.map((module) => module.name.toLowerCase()))
      for (const imported of result.modules) {
        let name = imported.name.replace(/[^A-Za-z0-9_]/g, '') || 'Modulo'
        if (!/^[A-Za-z]/.test(name)) name = `Modulo_${name}`
        let index = 1
        while (taken.has(name.toLowerCase())) {
          name = `${imported.name}${index}`
          index++
        }
        taken.add(name.toLowerCase())
        const attributes = imported.attributes.map((line) =>
          /Attribute\s+VB_Name/i.test(line) ? `Attribute VB_Name = "${name}"` : line
        )
        additions.push({
          id: `module:${name.toLowerCase()}:import`,
          name,
          streamName: name,
          kind: imported.kind,
          content: imported.content,
          attributes,
          codePage: current.codePage,
          isNew: true,
          displayName: imported.fileName
        })
        if (imported.warnings.length > 0)
          notify('info', `${imported.fileName}: ${imported.warnings.join(' ')}`)
      }
      setProject({ ...current, modules: [...current.modules, ...additions] })
      setDirty((previous) => {
        const next = new Set(previous)
        for (const module of additions) next.add(module.id)
        return next
      })
      setOpenIds((previous) => [...previous, additions[0].id])
      setActiveId(additions[0].id)
      notify(
        'success',
        `${additions.length} módulo(s) importado(s). Guarde para os escrever no projecto.`
      )
    } catch (reason) {
      notify('error', reason instanceof Error ? reason.message : 'Falha ao importar módulos.')
    }
  }

  const exportActive = async (): Promise<void> => {
    const current = projectRef.current
    if (!current || !activeId) return
    const module = current.modules.find((item) => item.id === activeId)
    if (!module) return
    const saved = await window.api.modules.export({
      fileName: moduleFileName(module),
      text: exportModuleText(module)
    })
    if (saved) notify('success', `Módulo exportado para ${saved}`)
  }

  const exportAll = async (): Promise<void> => {
    const current = projectRef.current
    if (!current) return
    const result = await window.api.modules.exportAll(
      current.modules
        .filter((module) => module.kind !== 'ribbon')
        .map((module) => ({
          name: module.name,
          kind: module.kind,
          content: module.content,
          attributes: module.attributes
        }))
    )
    if (result) notify('success', `${result.count} módulos exportados para ${result.directory}`)
  }

  const exportAddin = async (): Promise<void> => {
    if (!projectRef.current) {
      notify('error', 'Abra um projecto antes de exportar um suplemento.')
      return
    }
    try {
      if (dirty.size > 0 || deletedModules.length > 0 || ribbonDirty) {
        await save()
      }
      const result = await window.api.project.exportAddin()
      if (result) {
        notify('success', `Suplemento .xlam exportado para ${result.path}`)
      }
    } catch (reason) {
      notify('error', reason instanceof Error ? reason.message : 'Falha ao exportar o suplemento.')
    }
  }

  const formatActive = (): void => {
    const current = projectRef.current
    if (!current || !activeId) return
    const module = current.modules.find((item) => item.id === activeId)
    if (!module) return
    const formatted = formatModule(module.content)
    if (formatted !== module.content) updateContent(activeId, formatted)
  }

  const updateRibbon = (definition: RibbonDefinition): void => {
    try {
      const xml = buildRibbonXml(definition)
      setRibbonDefinition({ ...definition, managed: true, rawXml: xml })
      setRibbonDirty(true)
    } catch (reason) {
      notify('error', reason instanceof Error ? reason.message : 'Ribbon inválido.')
    }
  }

  const createRibbon = (): void => {
    if (!projectRef.current) {
      notify('error', 'Abra um projecto antes de criar um Ribbon.')
      return
    }
    if (ribbonDefinition?.rawXml && !ribbonDefinition.managed) {
      if (
        !window.confirm(
          'O customUI.xml existente não foi criado pelo VBA Code. Substituí-lo pelo novo designer pode remover elementos não suportados. Continuar?'
        )
      )
        return
    }
    const definition = createEmptyRibbon()
    setRibbonDefinition(definition)
    setRibbonDirty(true)
    notify('info', 'Novo Ribbon criado. Reveja os controlos e gere os callbacks antes de guardar.')
  }

  const generateRibbonCallbacks = (definition: RibbonDefinition): void => {
    const current = projectRef.current
    if (!current) return
    const existingCode = current.modules
      .filter((module) => module.kind !== 'ribbon')
      .map((module) => module.content)
      .join('\n')
    const block = generateCallbackBlock(definition, existingCode)
    if (block.warnings.length > 0) {
      notify('error', block.warnings.join(' '))
      return
    }
    if (!block.text) {
      notify(
        'info',
        block.skipped.length > 0
          ? `Todos os callbacks já existem: ${block.skipped.join(', ')}.`
          : 'Não há callbacks definidos nos controlos.'
      )
      return
    }

    const existing = current.modules.find(
      (module) => module.kind === 'module' && module.name.toLowerCase() === 'ribboncallbacks'
    )
    if (existing) {
      const updated = `${existing.content.replace(/\s+$/, '')}\n\n${block.text}`
      setProject({
        ...current,
        modules: current.modules.map((module) =>
          module.id === existing.id ? { ...module, content: updated } : module
        )
      })
      setDirty((previous) => new Set(previous).add(existing.id))
      setOpenIds((previous) =>
        previous.includes(existing.id) ? previous : [...previous, existing.id]
      )
      setActiveId(existing.id)
    } else {
      const module = buildModule(current, 'module', 'RibbonCallbacks')
      const created: VbaModule = { ...module, content: `${module.content}${block.text}` }
      setProject({ ...current, modules: [...current.modules, created] })
      setDirty((previous) => new Set(previous).add(created.id))
      setOpenIds((previous) => [...previous, created.id])
      setActiveId(created.id)
    }
    notify(
      'success',
      `${block.generated.length} callback(s) criados${
        block.skipped.length > 0 ? `; ${block.skipped.length} já existiam` : ''
      }.`
    )
  }

  const revealDiagnostic = (moduleId: string, line: number, column: number): void => {
    setActive(moduleId)
    setReveal({ moduleId, line, column, nonce: Date.now() })
  }

  return useMemo(
    () => ({
      status,
      path,
      fileName,
      project,
      readMs,
      saveMs,
      warnings,
      error,
      activeId,
      openIds,
      dirty,
      pendingChanges: dirty.size + deletedModules.length + (ribbonDirty ? 1 : 0),
      diagnostics,
      analysisMs,
      ribbonDefinition,
      ribbonDirty,
      notification,
      reveal,
      busy,
      open,
      openPath,
      restoreBackup,
      save,
      closeProject,
      setActive,
      closeTab,
      updateContent,
      createNewModule,
      createModuleFromTemplate,
      rename,
      remove,
      importModules,
      exportActive,
      exportAll,
      exportAddin,
      formatActive,
      revealDiagnostic,
      updateRibbon,
      createRibbon,
      generateRibbonCallbacks,
      runtimeLog,
      appendRuntimeLog,
      dismissNotification: () => setNotification(null)
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- handlers close over refs; state setters are stable
    [
      status,
      path,
      fileName,
      project,
      readMs,
      saveMs,
      warnings,
      error,
      activeId,
      openIds,
      dirty,
      deletedModules,
      diagnostics,
      analysisMs,
      ribbonDefinition,
      ribbonDirty,
      notification,
      reveal,
      runtimeLog,
      appendRuntimeLog,
      busy
    ]
  )
}

export function ProjectProvider({
  value,
  children
}: {
  value: ProjectStateValue
  children: ReactNode
}): React.JSX.Element {
  return <ProjectContext.Provider value={value}>{children}</ProjectContext.Provider>
}

export function useProject(): ProjectStateValue {
  const context = useContext(ProjectContext)
  if (!context) throw new Error('useProject usado fora do ProjectProvider.')
  return context
}
