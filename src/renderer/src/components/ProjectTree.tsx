import { useEffect, useRef, useState } from 'react'
import { Braces, Download, FileCode2, FilePlus2, FileTerminal, Upload, X } from 'lucide-react'
import { MODULE_KIND_LABEL, type ModuleKind, type VbaProject } from '../../../core/vba/model'

const GROUPS: Array<{ kinds: ModuleKind[]; label: string }> = [
  { kinds: ['document'], label: 'Documentos' },
  { kinds: ['form'], label: 'Formulários' },
  { kinds: ['class'], label: 'Classes' },
  { kinds: ['module'], label: 'Módulos' },
  { kinds: ['ribbon'], label: 'Ribbon' }
]

const BADGE: Record<ModuleKind, string> = {
  document: 'DOC',
  form: 'FRM',
  class: 'CLS',
  module: 'BAS',
  ribbon: 'RBN'
}

const KIND_ICON: Record<ModuleKind, React.JSX.Element> = {
  document: <FileTerminal size={13} />,
  form: <FileCode2 size={13} />,
  class: <Braces size={13} />,
  module: <FileCode2 size={13} />,
  ribbon: <Braces size={13} />
}

interface ProjectTreeProps {
  project: VbaProject | null
  activeId: string | null
  dirty: Set<string>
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
  const [newMenu, setNewMenu] = useState(false)
  const [renaming, setRenaming] = useState<{ id: string; value: string } | null>(null)
  const menuRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const close = (): void => {
      setMenu(null)
      setNewMenu(false)
    }
    window.addEventListener('click', close)
    return () => window.removeEventListener('click', close)
  }, [])

  const modules = props.project?.modules ?? []

  return (
    <aside className="sidebar">
      <div className="sidebar-header">
        <span>Explorador</span>
        {props.project ? <span className="mono">{modules.length} módulos</span> : null}
      </div>
      <div className="sidebar-body" onContextMenu={(event) => event.preventDefault()}>
        {props.project ? (
          GROUPS.map((group) => {
            const items = modules.filter((module) => group.kinds.includes(module.kind))
            if (items.length === 0) return null
            return (
              <div className="tree-section" key={group.label}>
                <div className="tree-section-label">{group.label}</div>
                {items.map((module) => (
                  <button
                    key={module.id}
                    className={`tree-item ${props.activeId === module.id ? 'active' : ''}`}
                    onClick={() => props.onSelect(module.id)}
                    onContextMenu={(event) => {
                      event.preventDefault()
                      event.stopPropagation()
                      setMenu({ x: event.clientX, y: event.clientY, id: module.id })
                    }}
                    title={`${module.name} — ${MODULE_KIND_LABEL[module.kind]}`}
                  >
                    <span className="kind">{BADGE[module.kind]}</span>
                    {KIND_ICON[module.kind]}
                    <span className="name">{module.name}</span>
                    {props.dirty.has(module.id) ? <span className="dirty-dot" /> : null}
                  </button>
                ))}
              </div>
            )
          })
        ) : (
          <div className="note" style={{ padding: '14px 10px' }}>
            Nenhum projecto aberto. Use <strong>Abrir</strong> ou importe módulos .bas/.cls/.frm.
          </div>
        )}
      </div>
      <div className="sidebar-footer">
        <button
          className="btn ghost"
          onClick={() => setNewMenu(true)}
          disabled={!props.project}
          title="Criar módulo"
        >
          <FilePlus2 size={13} /> Novo
        </button>
        <button
          className="btn ghost"
          onClick={props.onImport}
          disabled={!props.project}
          title="Importar .bas/.cls/.frm"
        >
          <Upload size={13} /> Importar
        </button>
      </div>

      {newMenu ? (
        <div className="overlay" onClick={() => setNewMenu(false)}>
          <div
            className="dialog"
            style={{ width: 320 }}
            onClick={(event) => event.stopPropagation()}
          >
            <div className="dialog-header">
              <h3>Novo módulo</h3>
              <button className="icon-btn" onClick={() => setNewMenu(false)}>
                <X size={14} />
              </button>
            </div>
            <div className="dialog-body">
              {(['module', 'class', 'form'] as ModuleKind[]).map((kind) => (
                <button
                  key={kind}
                  className="btn"
                  style={{ justifyContent: 'flex-start' }}
                  onClick={() => {
                    props.onCreate(kind)
                    setNewMenu(false)
                  }}
                >
                  {KIND_ICON[kind]} {MODULE_KIND_LABEL[kind]} (.
                  {kind === 'module' ? 'bas' : kind === 'class' ? 'cls' : 'frm'})
                </button>
              ))}
              <div className="note">
                Os módulos criados ficam pendentes até Guardar. Formulários são criados sem designer
                binário — os controlos têm de ser desenhados no editor de VBA.
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {menu ? (
        <div
          ref={menuRef}
          className="dialog"
          style={{
            position: 'fixed',
            left: menu.x,
            top: menu.y,
            width: 200,
            padding: 6,
            zIndex: 70
          }}
          onClick={(event) => event.stopPropagation()}
        >
          {[
            {
              label: 'Renomear',
              disabled: (() => {
                const module = modules.find((item) => item.id === menu.id)
                return module?.kind === 'document' || module?.kind === 'ribbon'
              })(),
              action: () =>
                setRenaming({
                  id: menu.id,
                  value: modules.find((m) => m.id === menu.id)?.name ?? ''
                })
            },
            { label: 'Exportar módulo', action: () => props.onExport(menu.id) },
            {
              label: 'Eliminar',
              disabled: (() => {
                const module = modules.find((item) => item.id === menu.id)
                return module?.kind === 'document' || module?.kind === 'ribbon'
              })(),
              action: () => props.onRemove(menu.id)
            }
          ].map((item) => (
            <button
              key={item.label}
              className="tree-item"
              disabled={item.disabled}
              title={
                item.disabled
                  ? 'Módulos de documento e Ribbon são geridos pelo próprio livro.'
                  : undefined
              }
              onClick={() => {
                if (item.disabled) return
                item.action()
                setMenu(null)
              }}
            >
              {item.label}
            </button>
          ))}
        </div>
      ) : null}

      {renaming ? (
        <div className="overlay" onClick={() => setRenaming(null)}>
          <div
            className="dialog"
            style={{ width: 380 }}
            onClick={(event) => event.stopPropagation()}
          >
            <div className="dialog-header">
              <h3>Renomear módulo</h3>
              <button className="icon-btn" onClick={() => setRenaming(null)}>
                <X size={14} />
              </button>
            </div>
            <div className="dialog-body">
              <div className="field">
                <label>Novo nome</label>
                <input
                  className="input"
                  autoFocus
                  value={renaming.value}
                  onChange={(event) => setRenaming({ ...renaming, value: event.target.value })}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') {
                      props.onRename(renaming.id, renaming.value)
                      setRenaming(null)
                    }
                    if (event.key === 'Escape') setRenaming(null)
                  }}
                />
                <span className="help">
                  Letras, dígitos e underscores; até 31 caracteres. O stream, o índice, o PROJECT e
                  o PROJECTwm são renomeados em conjunto.
                </span>
              </div>
            </div>
            <div className="dialog-footer">
              <button className="btn ghost" onClick={() => setRenaming(null)}>
                Cancelar
              </button>
              <button
                className="btn primary"
                onClick={() => {
                  props.onRename(renaming.id, renaming.value)
                  setRenaming(null)
                }}
              >
                Renomear
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {props.project ? (
        <button
          className="btn ghost"
          style={{ margin: '0 8px 8px' }}
          onClick={props.onExportAll}
          title="Exportar todos os módulos"
        >
          <Download size={13} /> Exportar tudo
        </button>
      ) : null}
    </aside>
  )
}
