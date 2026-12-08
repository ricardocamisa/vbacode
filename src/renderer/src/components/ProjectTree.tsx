import { useEffect, useRef, useState } from 'react'
import {
  Box,
  Braces,
  ChevronDown,
  ChevronRight,
  Download,
  FileCode2,
  FilePlus2,
  FileSpreadsheet,
  Folder,
  FolderOpen,
  PanelTop,
  Plus,
  Upload,
  X
} from 'lucide-react'
import { MODULE_KIND_LABEL, type ModuleKind, type VbaProject } from '../../../core/vba/model'
import { MODULE_EXTENSION as EXTENSION, moduleDisplayName } from '../lib/moduleName'

const GROUPS: Array<{ kinds: ModuleKind[]; label: string }> = [
  { kinds: ['document'], label: 'Microsoft Excel Objects' },
  { kinds: ['form'], label: 'Forms' },
  { kinds: ['module'], label: 'Modules' },
  { kinds: ['class'], label: 'Class Modules' },
  { kinds: ['ribbon'], label: 'Ribbon Customization' }
]

const KIND_ICON: Record<ModuleKind, React.JSX.Element> = {
  document: <FileSpreadsheet size={14} />,
  form: <PanelTop size={14} />,
  class: <Box size={14} />,
  module: <FileCode2 size={14} />,
  ribbon: <Braces size={14} />
}

interface ProjectTreeProps {
  project: VbaProject | null
  fileName: string | null
  activeId: string | null
  dirty: Set<string>
  onOpen: () => void
  onSelect: (id: string) => void
  onCreate: (kind: ModuleKind) => void
  onImport: () => void
  onExportAll: () => void
  onExport: (id: string) => void
  onRename: (id: string, name: string) => void
  onRemove: (id: string) => void
}

export function ProjectTree(props: ProjectTreeProps): React.JSX.Element {
  const [menu, setMenu] = useState<{ x: number; y: number; id: string } | null>(null)
  const [plusOpen, setPlusOpen] = useState(false)
  const [rootOpen, setRootOpen] = useState(true)
  const [collapsedGroups, setCollapsedGroups] = useState<Set<ModuleKind>>(new Set())
  const [renaming, setRenaming] = useState<{ id: string; value: string } | null>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const renameRef = useRef<HTMLInputElement>(null)
  const cancelRenameRef = useRef(false)
  const renamingId = renaming?.id

  useEffect(() => {
    if (!renamingId) return
    cancelRenameRef.current = false
    renameRef.current?.focus()
    renameRef.current?.select()
  }, [renamingId])

  const canRename = (id: string): boolean => {
    const module = modules.find((item) => item.id === id)
    return module?.kind !== 'document' && module?.kind !== 'ribbon'
  }

  const startRename = (id: string): void => {
    if (!canRename(id)) return
    setRenaming({ id, value: modules.find((item) => item.id === id)?.name ?? '' })
  }

  const finishRename = (commit: boolean): void => {
    if (!renaming) return
    const module = modules.find((item) => item.id === renaming.id)
    const nextName = renaming.value.trim()
    setRenaming(null)
    if (commit && module && nextName && nextName !== module.name) {
      props.onRename(renaming.id, nextName)
    }
  }

  useEffect(() => {
    const close = (): void => {
      setMenu(null)
      setPlusOpen(false)
    }
    window.addEventListener('click', close)
    return () => window.removeEventListener('click', close)
  }, [])

  const modules = props.project?.modules ?? []
  const workbookName = props.fileName?.replace(/\.[^.]+$/, '') ?? ''
  const projectLabel = `VBAProject${workbookName ? ` (${workbookName})` : ''}`

  const toggleGroup = (kind: ModuleKind): void => {
    setCollapsedGroups((current) => {
      const next = new Set(current)
      if (next.has(kind)) next.delete(kind)
      else next.add(kind)
      return next
    })
  }

  return (
    <aside className="sidebar">
      <div className="sidebar-header">
        <span>Explorer</span>
        {props.project ? (
          <button
            className="sidebar-plus"
            title="New component or import"
            onClick={(event) => {
              event.stopPropagation()
              setPlusOpen((current) => !current)
            }}
          >
            <Plus size={16} />
          </button>
        ) : null}
      </div>

      {plusOpen ? (
        <div
          className="sidebar-plus-menu"
          onClick={(event) => event.stopPropagation()}
          ref={menuRef}
        >
          {(['module', 'class', 'form'] as ModuleKind[]).map((kind) => (
            <button
              key={kind}
              className="menu-entry"
              onClick={() => {
                props.onCreate(kind)
                setPlusOpen(false)
              }}
            >
              <span className="menu-icon">{KIND_ICON[kind]}</span>
              {MODULE_KIND_LABEL[kind]} (.{EXTENSION[kind]})
            </button>
          ))}
          <div className="menu-separator" />
          <button
            className="menu-entry"
            onClick={() => {
              props.onImport()
              setPlusOpen(false)
            }}
          >
            <span className="menu-icon">
              <Upload size={14} />
            </span>
            Import modules…
          </button>
          <button
            className="menu-entry"
            onClick={() => {
              props.onExportAll()
              setPlusOpen(false)
            }}
          >
            <span className="menu-icon">
              <Download size={14} />
            </span>
            Export all modules…
          </button>
        </div>
      ) : null}

      <div className="sidebar-body" onContextMenu={(event) => event.preventDefault()}>
        {props.project ? (
          <>
            <button className="tree-root" onClick={() => setRootOpen((current) => !current)}>
              {rootOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
              <FileSpreadsheet size={14} className="kind-doc" />
              <span>{projectLabel}</span>
            </button>

            {rootOpen
              ? GROUPS.map((group) => {
                  const items = modules.filter((module) => group.kinds.includes(module.kind))
                  const collapsed = collapsedGroups.has(group.kinds[0])
                  return (
                    <div className="tree-group" key={group.label}>
                      <button
                        className="tree-group-row"
                        onClick={() => toggleGroup(group.kinds[0])}
                      >
                        {collapsed ? <ChevronRight size={13} /> : <ChevronDown size={13} />}
                        {collapsed ? (
                          <Folder size={14} className="kind-folder" />
                        ) : (
                          <FolderOpen size={14} className="kind-folder-open" />
                        )}
                        <span>{group.label}</span>
                        <span className="tree-count">({items.length})</span>
                      </button>
                      {!collapsed
                        ? items.map((module) =>
                            renaming?.id === module.id ? (
                              <div className="tree-item active renaming" key={module.id}>
                                <span className={`file-icon ${module.kind}`}>
                                  {KIND_ICON[module.kind]}
                                </span>
                                <input
                                  ref={renameRef}
                                  className="tree-rename-input"
                                  value={renaming.value}
                                  aria-label={`Novo nome de ${module.name}`}
                                  onChange={(event) =>
                                    setRenaming({ id: module.id, value: event.target.value })
                                  }
                                  onBlur={() => {
                                    const commit = !cancelRenameRef.current
                                    cancelRenameRef.current = false
                                    finishRename(commit)
                                  }}
                                  onKeyDown={(event) => {
                                    if (event.key === 'Enter') {
                                      event.preventDefault()
                                      event.currentTarget.blur()
                                    }
                                    if (event.key === 'Escape') {
                                      event.preventDefault()
                                      cancelRenameRef.current = true
                                      event.currentTarget.blur()
                                    }
                                  }}
                                />
                                {props.dirty.has(module.id) ? <span className="dirty-dot" /> : null}
                              </div>
                            ) : (
                              <button
                                key={module.id}
                                className={`tree-item ${props.activeId === module.id ? 'active' : ''}`}
                                onClick={() => props.onSelect(module.id)}
                                onDoubleClick={() => startRename(module.id)}
                                onKeyDown={(event) => {
                                  if (event.key === 'F2') {
                                    event.preventDefault()
                                    startRename(module.id)
                                  }
                                }}
                                onContextMenu={(event) => {
                                  event.preventDefault()
                                  event.stopPropagation()
                                  setMenu({ x: event.clientX, y: event.clientY, id: module.id })
                                }}
                                title={`${module.name} — ${MODULE_KIND_LABEL[module.kind]}`}
                              >
                                <span className={`file-icon ${module.kind}`}>
                                  {KIND_ICON[module.kind]}
                                </span>
                                <span className="name">{moduleDisplayName(module)}</span>
                                {props.dirty.has(module.id) ? <span className="dirty-dot" /> : null}
                              </button>
                            )
                          )
                        : null}
                    </div>
                  )
                })
              : null}
          </>
        ) : (
          <div className="explorer-empty">
            <div className="explorer-empty-icon">
              <FileCode2 size={20} />
            </div>
            <p>No VBA project loaded. Start by opening an Excel file.</p>
            <button className="btn primary small" onClick={props.onOpen}>
              <FolderOpen size={13} /> Open Project
            </button>
          </div>
        )}
      </div>

      {menu ? (
        <div
          ref={menuRef}
          className="dialog context-menu"
          style={{ position: 'fixed', left: menu.x, top: menu.y, zIndex: 70 }}
          onClick={(event) => event.stopPropagation()}
        >
          {[
            {
              label: 'Rename',
              icon: <FilePlus2 size={13} />,
              disabled: (() => {
                const module = modules.find((item) => item.id === menu.id)
                return module?.kind === 'document' || module?.kind === 'ribbon'
              })(),
              action: () => startRename(menu.id)
            },
            {
              label: 'Export module',
              icon: <Download size={13} />,
              action: () => props.onExport(menu.id)
            },
            {
              label: 'Delete',
              icon: <X size={13} />,
              disabled: (() => {
                const module = modules.find((item) => item.id === menu.id)
                return module?.kind === 'document' || module?.kind === 'ribbon'
              })(),
              action: () => props.onRemove(menu.id)
            }
          ].map((item) => (
            <button
              key={item.label}
              className="menu-entry"
              disabled={item.disabled}
              title={
                item.disabled
                  ? 'Document and Ribbon modules are managed by the workbook itself.'
                  : undefined
              }
              onClick={() => {
                if (item.disabled) return
                item.action()
                setMenu(null)
              }}
            >
              {item.icon}
              {item.label}
            </button>
          ))}
        </div>
      ) : null}
    </aside>
  )
}
