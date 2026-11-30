import { useMemo, useState } from 'react'
import {
  AlertTriangle,
  Braces,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  MousePointer2,
  Plus,
  Sparkles,
  Trash2,
  Wand2
} from 'lucide-react'
import {
  buildRibbonXml,
  countRibbonControls,
  RIBBON_MANAGED_MARKER,
  type RibbonControl,
  type RibbonDefinition,
  type RibbonGroup,
  type RibbonTab
} from '../../../core/vba/ribbon'

interface Selection {
  tab: number
  group: number
  control: number
}

interface Props {
  definition: RibbonDefinition | null
  dirty: boolean
  busy: boolean
  onUpdate: (definition: RibbonDefinition) => void
  onCreate: () => void
  onGenerateCallbacks: (definition: RibbonDefinition) => void
}

function clone(definition: RibbonDefinition): RibbonDefinition {
  return JSON.parse(JSON.stringify(definition)) as RibbonDefinition
}

function uniqueId(prefix: string): string {
  return `${prefix}${Date.now().toString(36)}${Math.floor(Math.random() * 1000)}`
}

function clamp(value: number, max: number): number {
  if (max < 0) return 0
  return Math.max(0, Math.min(value, max))
}

function newControl(kind: RibbonControl['kind']): RibbonControl {
  const suffix = uniqueId('')
  if (kind === 'editBox') {
    return {
      kind,
      id: `edit${suffix}`,
      label: 'Campo',
      callback: `RibbonCampo${suffix}`,
      text: ''
    }
  }
  if (kind === 'toggleButton') {
    return {
      kind,
      id: `tgl${suffix}`,
      label: 'Alternar',
      callback: `RibbonAlternar${suffix}`,
      size: 'large'
    }
  }
  return {
    kind: 'button',
    id: `btn${suffix}`,
    label: 'Botão',
    callback: `RibbonBotao${suffix}`,
    imageMso: 'HappyFace',
    size: 'large'
  }
}

function controlIcon(control: RibbonControl): string {
  if (control.kind === 'editBox') return 'abc'
  if (control.kind === 'toggleButton') return '◉'
  return control.size === 'large' ? '▣' : '▫'
}

export function RibbonDesigner({
  definition,
  dirty,
  busy,
  onUpdate,
  onCreate,
  onGenerateCallbacks
}: Props): React.JSX.Element {
  const [selection, setSelection] = useState<Selection>({ tab: 0, group: 0, control: 0 })
  const [dragSource, setDragSource] = useState<Selection | null>(null)

  const xmlPreview = useMemo(() => {
    if (!definition) return ''
    try {
      return buildRibbonXml(definition)
    } catch (reason) {
      return `<!-- XML inválido: ${reason instanceof Error ? reason.message : 'erro'} -->`
    }
  }, [definition])

  if (!definition) {
    return (
      <section className="ribbon-screen">
        <div className="ribbon-empty">
          <div className="ribbon-empty-mark">
            <Braces size={30} />
          </div>
          <h2>Sem RibbonX neste projecto</h2>
          <p>
            Crie um separador personalizado com botões, toggles e campos de texto. O XML
            <span className="mono"> customUI.xml </span>e os callbacks VBA são gerados e guardados
            com o livro.
          </p>
          <button className="btn primary" onClick={onCreate} disabled={busy}>
            <Plus size={14} /> Criar Ribbon
          </button>
        </div>
      </section>
    )
  }

  const tabs = definition.tabs
  const tabIndex = clamp(selection.tab, tabs.length - 1)
  const tab = tabs[tabIndex]
  const groupIndex = tab ? clamp(selection.group, tab.groups.length - 1) : 0
  const group = tab?.groups[groupIndex]
  const controlIndex = group ? clamp(selection.control, group.controls.length - 1) : 0
  const control = group?.controls[controlIndex]

  const mutate = (callback: (next: RibbonDefinition) => void): void => {
    const next = clone(definition)
    callback(next)
    onUpdate(next)
  }

  const select = (next: Partial<Selection>): void => {
    setSelection((current) => ({ ...current, ...next }))
  }

  const updateTab = (patch: Partial<RibbonTab>): void => {
    if (!tab) return
    mutate((next) => {
      next.tabs[tabIndex] = { ...next.tabs[tabIndex], ...patch }
    })
  }

  const updateGroup = (patch: Partial<RibbonGroup>): void => {
    if (!tab || !group) return
    mutate((next) => {
      next.tabs[tabIndex].groups[groupIndex] = {
        ...next.tabs[tabIndex].groups[groupIndex],
        ...patch
      }
    })
  }

  const updateControl = (patch: Partial<RibbonControl>): void => {
    if (!group || !control) return
    mutate((next) => {
      next.tabs[tabIndex].groups[groupIndex].controls[controlIndex] = {
        ...next.tabs[tabIndex].groups[groupIndex].controls[controlIndex],
        ...patch
      } as RibbonControl
    })
  }

  const addTab = (): void => {
    mutate((next) => {
      next.tabs.push({ id: uniqueId('tab'), label: 'Novo separador', groups: [] })
    })
    select({ tab: tabs.length, group: 0, control: 0 })
  }

  const addGroup = (): void => {
    if (!tab) return
    mutate((next) => {
      next.tabs[tabIndex].groups.push({
        id: uniqueId('grp'),
        label: 'Novo grupo',
        controls: []
      })
    })
    select({ group: tab.groups.length, control: 0 })
  }

  const addControl = (kind: RibbonControl['kind']): void => {
    if (!tab || !group) return
    mutate((next) => {
      next.tabs[tabIndex].groups[groupIndex].controls.push(newControl(kind))
    })
    select({ control: group.controls.length })
  }

  const removeTab = (): void => {
    if (!tab) return
    mutate((next) => {
      next.tabs.splice(tabIndex, 1)
    })
    setSelection({ tab: Math.max(0, tabIndex - 1), group: 0, control: 0 })
  }

  const removeGroup = (): void => {
    if (!tab || !group) return
    mutate((next) => {
      next.tabs[tabIndex].groups.splice(groupIndex, 1)
    })
    setSelection((current) => ({ ...current, group: Math.max(0, groupIndex - 1), control: 0 }))
  }

  const removeControl = (): void => {
    if (!tab || !group || !control) return
    mutate((next) => {
      next.tabs[tabIndex].groups[groupIndex].controls.splice(controlIndex, 1)
    })
    setSelection((current) => ({ ...current, control: Math.max(0, controlIndex - 1) }))
  }

  const moveTab = (delta: number): void => {
    const target = tabIndex + delta
    if (!tab || target < 0 || target >= tabs.length) return
    mutate((next) => {
      const [item] = next.tabs.splice(tabIndex, 1)
      next.tabs.splice(target, 0, item)
    })
    select({ tab: target })
  }

  const moveGroup = (delta: number): void => {
    if (!tab || !group) return
    const target = groupIndex + delta
    if (target < 0 || target >= tab.groups.length) return
    mutate((next) => {
      const [item] = next.tabs[tabIndex].groups.splice(groupIndex, 1)
      next.tabs[tabIndex].groups.splice(target, 0, item)
    })
    select({ group: target, control: 0 })
  }

  const moveControl = (delta: number): void => {
    if (!group || !control) return
    const target = controlIndex + delta
    if (target < 0 || target >= group.controls.length) return
    mutate((next) => {
      const [item] = next.tabs[tabIndex].groups[groupIndex].controls.splice(controlIndex, 1)
      next.tabs[tabIndex].groups[groupIndex].controls.splice(target, 0, item)
    })
    select({ control: target })
  }

  const dropControl = (targetGroup: number, targetControl: number): void => {
    if (!dragSource) {
      setDragSource(null)
      return
    }
    const sourceTab = dragSource.tab
    const sourceGroup = dragSource.group
    const sourceControl = dragSource.control
    if (sourceTab === tabIndex && sourceGroup === targetGroup && sourceControl === targetControl) {
      setDragSource(null)
      return
    }
    mutate((next) => {
      const from = next.tabs[sourceTab]?.groups[sourceGroup]?.controls[sourceControl]
      if (!from) return
      next.tabs[sourceTab].groups[sourceGroup].controls.splice(sourceControl, 1)
      const toGroup = next.tabs[tabIndex]?.groups[targetGroup]
      if (!toGroup) return
      const target = Math.min(targetControl, toGroup.controls.length)
      toGroup.controls.splice(target, 0, from)
    })
    setSelection({ tab: tabIndex, group: targetGroup, control: targetControl })
    setDragSource(null)
  }

  return (
    <section className="ribbon-screen">
      <header className="ribbon-screen-header">
        <div>
          <div className="ribbon-eyebrow">
            RibbonX <span className="dot" /> {countRibbonControls(definition)} controlos
          </div>
          <h2>Designer Ribbon</h2>
          <div className="ribbon-subtitle">
            {definition.managed ? (
              <span className="ribbon-managed">Gerido pelo VBA Code</span>
            ) : (
              <span className="ribbon-existing">CustomUI existente</span>
            )}
            {dirty ? <span className="ribbon-dirty">alterações por guardar</span> : null}
            {definition.sourcePath ? (
              <span className="mono muted">{definition.sourcePath}</span>
            ) : null}
          </div>
        </div>
        <div className="ribbon-actions">
          <button className="btn" onClick={onCreate} disabled={busy}>
            <Sparkles size={13} /> Novo design
          </button>
          <button
            className="btn primary"
            onClick={() => onGenerateCallbacks(definition)}
            disabled={busy}
          >
            <Wand2 size={13} /> Gerar callbacks
          </button>
        </div>
      </header>

      {definition.unsupported.length > 0 ? (
        <div className="ribbon-warning">
          <AlertTriangle size={15} />
          <div>
            <strong>Este customUI tem elementos que o designer visual não compreende.</strong>
            <div>
              {definition.unsupported.slice(0, 8).join(' · ')}
              {definition.unsupported.length > 8 ? ' · …' : ''}
            </div>
            <div>
              O XML original é mantido intacto até criar um novo design. Editar visualmente sem o
              substituir não é permitido para evitar perda de RibbonX.
            </div>
          </div>
        </div>
      ) : null}

      <div className="ribbon-body">
        <div className="ribbon-canvas-pane">
          <div className="ribbon-tabs-bar">
            {tabs.map((item, index) => (
              <button
                key={item.id}
                className={`ribbon-tab ${index === tabIndex ? 'active' : ''}`}
                onClick={() => select({ tab: index, group: 0, control: 0 })}
              >
                {item.label || '(sem nome)'}
              </button>
            ))}
            <button className="ribbon-tab add" onClick={addTab} title="Adicionar separador">
              <Plus size={13} />
            </button>
          </div>

          <div className="ribbon-surface">
            {tab ? (
              <>
                <div className="ribbon-surface-title">
                  <span>{tab.label}</span>
                  <span className="mono muted">{tab.id}</span>
                </div>
                <div className="ribbon-groups">
                  {tab.groups.map((item, index) => (
                    <div
                      key={item.id}
                      className={`ribbon-group ${index === groupIndex ? 'selected' : ''}`}
                      onClick={() => select({ group: index, control: 0 })}
                    >
                      <div className="ribbon-group-controls">
                        {item.controls.map((entry, entryIndex) => (
                          <button
                            key={entry.id}
                            draggable
                            className={`ribbon-control ${
                              index === groupIndex && entryIndex === controlIndex ? 'selected' : ''
                            } ${entry.kind === 'editBox' ? 'field' : ''}`}
                            onClick={(event) => {
                              event.stopPropagation()
                              select({ group: index, control: entryIndex })
                            }}
                            onDragStart={() =>
                              setDragSource({ tab: tabIndex, group: index, control: entryIndex })
                            }
                            onDragOver={(event) => event.preventDefault()}
                            onDrop={(event) => {
                              event.stopPropagation()
                              dropControl(index, entryIndex)
                            }}
                            title={`${entry.label} — ${entry.callback || 'sem callback'}`}
                          >
                            <span className="ribbon-control-icon">{controlIcon(entry)}</span>
                            <span>{entry.label || '(sem nome)'}</span>
                          </button>
                        ))}
                        {item.controls.length === 0 ? (
                          <span className="ribbon-group-empty">Sem controlos</span>
                        ) : null}
                      </div>
                      <div className="ribbon-group-label">{item.label}</div>
                      {item.controls.length === 0 ? (
                        <div className="ribbon-group-add">
                          <button className="link-btn" onClick={() => addControl('button')}>
                            + botão
                          </button>
                        </div>
                      ) : null}
                    </div>
                  ))}
                  <div className="ribbon-add-group">
                    <button className="btn ghost" onClick={addGroup}>
                      <Plus size={13} /> Grupo
                    </button>
                  </div>
                </div>
              </>
            ) : null}
          </div>

          <div className="ribbon-inspector">
            <div className="ribbon-inspector-head">
              <div>
                <strong>Propriedades</strong>
                <span className="muted">
                  {control ? 'controlo' : group ? 'grupo' : tab ? 'separador' : 'nada seleccionado'}
                </span>
              </div>
              <div className="ribbon-inspector-tools">
                {tab ? (
                  <>
                    <button
                      className="icon-btn"
                      title="Mover separador para a esquerda"
                      onClick={() => moveTab(-1)}
                    >
                      <ChevronLeft size={14} />
                    </button>
                    <button
                      className="icon-btn"
                      title="Mover separador para a direita"
                      onClick={() => moveTab(1)}
                    >
                      <ChevronRight size={14} />
                    </button>
                  </>
                ) : null}
                {group ? (
                  <>
                    <button
                      className="icon-btn"
                      title="Mover grupo para cima"
                      onClick={() => moveGroup(-1)}
                    >
                      <ChevronUp size={14} />
                    </button>
                    <button
                      className="icon-btn"
                      title="Mover grupo para baixo"
                      onClick={() => moveGroup(1)}
                    >
                      <ChevronDown size={14} />
                    </button>
                  </>
                ) : null}
                {control ? (
                  <>
                    <button
                      className="icon-btn"
                      title="Mover controlo para trás"
                      onClick={() => moveControl(-1)}
                    >
                      <ChevronLeft size={14} />
                    </button>
                    <button
                      className="icon-btn"
                      title="Mover controlo para a frente"
                      onClick={() => moveControl(1)}
                    >
                      <ChevronRight size={14} />
                    </button>
                  </>
                ) : null}
              </div>
            </div>

            {control && group ? (
              <div className="ribbon-form">
                <label>
                  Etiqueta
                  <input
                    value={control.label}
                    onChange={(event) => updateControl({ label: event.target.value })}
                  />
                </label>
                <label>
                  ID RibbonX
                  <input
                    className="mono"
                    value={control.id}
                    onChange={(event) => updateControl({ id: event.target.value })}
                  />
                </label>
                <label>
                  Callback VBA
                  <input
                    className="mono"
                    value={control.callback}
                    onChange={(event) => updateControl({ callback: event.target.value })}
                  />
                </label>
                {control.kind !== 'editBox' ? (
                  <>
                    <label>
                      Ícone imageMso
                      <input
                        className="mono"
                        value={control.imageMso ?? ''}
                        placeholder="HappyFace"
                        onChange={(event) => updateControl({ imageMso: event.target.value })}
                      />
                    </label>
                    <label>
                      Tamanho
                      <select
                        value={control.size ?? 'normal'}
                        onChange={(event) =>
                          updateControl({ size: event.target.value as 'normal' | 'large' })
                        }
                      >
                        <option value="normal">Normal</option>
                        <option value="large">Grande</option>
                      </select>
                    </label>
                  </>
                ) : (
                  <label>
                    Texto inicial
                    <input
                      value={control.text ?? ''}
                      onChange={(event) => updateControl({ text: event.target.value })}
                    />
                  </label>
                )}
                <label>
                  Screentip
                  <input
                    value={control.screentip ?? ''}
                    onChange={(event) => updateControl({ screentip: event.target.value })}
                  />
                </label>
                <label>
                  Supertip
                  <textarea
                    rows={2}
                    value={control.supertip ?? ''}
                    onChange={(event) => updateControl({ supertip: event.target.value })}
                  />
                </label>
                <button className="btn danger small" onClick={removeControl}>
                  <Trash2 size={13} /> Remover controlo
                </button>
              </div>
            ) : group && tab ? (
              <div className="ribbon-form">
                <label>
                  Etiqueta do grupo
                  <input
                    value={group.label}
                    onChange={(event) => updateGroup({ label: event.target.value })}
                  />
                </label>
                <label>
                  ID do grupo
                  <input
                    className="mono"
                    value={group.id}
                    onChange={(event) => updateGroup({ id: event.target.value })}
                  />
                </label>
                <div className="ribbon-add-controls">
                  <span>Adicionar:</span>
                  <button className="btn small" onClick={() => addControl('button')}>
                    Botão
                  </button>
                  <button className="btn small" onClick={() => addControl('toggleButton')}>
                    Toggle
                  </button>
                  <button className="btn small" onClick={() => addControl('editBox')}>
                    Campo
                  </button>
                </div>
                <button className="btn danger small" onClick={removeGroup}>
                  <Trash2 size={13} /> Remover grupo
                </button>
              </div>
            ) : tab ? (
              <div className="ribbon-form">
                <label>
                  Etiqueta do separador
                  <input
                    value={tab.label}
                    onChange={(event) => updateTab({ label: event.target.value })}
                  />
                </label>
                <label>
                  ID do separador
                  <input
                    className="mono"
                    value={tab.id}
                    onChange={(event) => updateTab({ id: event.target.value })}
                  />
                </label>
                <button className="btn danger small" onClick={removeTab}>
                  <Trash2 size={13} /> Remover separador
                </button>
              </div>
            ) : (
              <div className="ribbon-form-help">
                <MousePointer2 size={15} /> Seleccione um separador, grupo ou controlo.
              </div>
            )}
          </div>
        </div>

        <aside className="ribbon-xml-pane">
          <div className="ribbon-xml-head">
            <div>
              <strong>customUI.xml</strong>
              <span className="muted">pré-visualização</span>
            </div>
            <span className={`ribbon-sync ${dirty ? 'dirty' : ''}`}>
              {dirty ? 'por guardar' : 'sincronizado'}
            </span>
          </div>
          <pre className="ribbon-xml">{xmlPreview}</pre>
          <div className="ribbon-xml-note">
            O XML é gerado a partir do designer.{' '}
            {RIBBON_MANAGED_MARKER.replace(/<!--|-->/g, '').trim()}
          </div>
        </aside>
      </div>
    </section>
  )
}
