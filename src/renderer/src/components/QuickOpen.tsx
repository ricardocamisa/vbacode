import { useMemo, useState } from 'react'
import type { VbaProject } from '../../../core/vba/model'
import { searchProject, type ProjectSearchHit } from '../../../core/vba/analysis/search'

interface QuickOpenProps {
  project: VbaProject
  onSelect: (id: string) => void
  onReveal: (moduleId: string, line: number, column: number) => void
  onClose: () => void
}

const KIND_LABEL: Record<ProjectSearchHit['kind'], string> = {
  module: 'MOD',
  symbol: 'SYM',
  text: 'TXT'
}

export function QuickOpen(props: QuickOpenProps): React.JSX.Element {
  const [query, setQuery] = useState('')
  const [index, setIndex] = useState(0)

  const results = useMemo(
    () =>
      searchProject(
        props.project.modules.map((module) => ({
          id: module.id,
          name: module.name,
          content: module.content
        })),
        query
      ),
    [props.project, query]
  )

  const safeIndex = results.length > 0 ? Math.min(index, results.length - 1) : 0

  const choose = (position: number): void => {
    const hit = results[position]
    if (!hit) return
    if (hit.kind === 'module' && (!query.trim() || hit.line === 1)) {
      props.onSelect(hit.moduleId)
    } else {
      props.onReveal(hit.moduleId, hit.line, hit.column)
    }
    props.onClose()
  }

  return (
    <div className="overlay" onClick={props.onClose}>
      <div className="dialog quick-open" onClick={(event) => event.stopPropagation()}>
        <div className="quick-open-input-wrap">
          <span className="quick-open-prefix">⌕</span>
          <input
            className="input quick-open-input"
            autoFocus
            placeholder="Pesquisar módulo, símbolo ou código…"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value)
              setIndex(0)
            }}
            onKeyDown={(event) => {
              if (event.key === 'Escape') props.onClose()
              if (event.key === 'ArrowDown') {
                event.preventDefault()
                setIndex(Math.min(safeIndex + 1, Math.max(0, results.length - 1)))
              }
              if (event.key === 'ArrowUp') {
                event.preventDefault()
                setIndex(Math.max(safeIndex - 1, 0))
              }
              if (event.key === 'Enter') choose(safeIndex)
            }}
          />
          <span className="quick-open-hint">@ símbolos · # código</span>
        </div>
        <div className="quick-open-results">
          {results.map((hit, position) => (
            <button
              key={`${hit.moduleId}-${hit.kind}-${hit.line}-${hit.column}-${position}`}
              className={`quick-open-row ${position === safeIndex ? 'active' : ''}`}
              onClick={() => choose(position)}
            >
              <span className={`quick-open-kind ${hit.kind}`}>{KIND_LABEL[hit.kind]}</span>
              <span className="quick-open-main">
                <span className="quick-open-title">{hit.title}</span>
                <span className="quick-open-detail">{hit.detail}</span>
              </span>
              {hit.kind !== 'module' ? (
                <span className="quick-open-location">
                  {hit.moduleName}:{hit.line}
                </span>
              ) : null}
            </button>
          ))}
          {results.length === 0 ? (
            <div className="quick-open-empty">
              Sem correspondências. Tente o nome de um módulo, `End Sub` ou `@MinhaFuncao`.
            </div>
          ) : null}
        </div>
        <div className="quick-open-footer">
          <span>{results.length} resultados locais</span>
          <span>↑↓ navegar · Enter abrir · Esc fechar</span>
        </div>
      </div>
    </div>
  )
}
