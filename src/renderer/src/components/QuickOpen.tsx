import { useMemo, useState } from 'react'
import type { VbaProject } from '../../../core/vba/model'
import { MODULE_KIND_LABEL } from '../../../core/vba/model'

interface QuickOpenProps {
  project: VbaProject
  onSelect: (id: string) => void
  onClose: () => void
}

export function QuickOpen(props: QuickOpenProps): React.JSX.Element {
  const [query, setQuery] = useState('')
  const [index, setIndex] = useState(0)

  const results = useMemo(() => {
    const lower = query.toLowerCase()
    return props.project.modules
      .filter(
        (module) =>
          !lower || module.name.toLowerCase().includes(lower) || module.kind.includes(lower)
      )
      .slice(0, 30)
  }, [props.project, query])

  const safeIndex = results.length > 0 ? Math.min(index, results.length - 1) : 0

  const choose = (position: number): void => {
    const module = results[position]
    if (!module) return
    props.onSelect(module.id)
    props.onClose()
  }

  return (
    <div className="overlay" onClick={props.onClose}>
      <div
        className="dialog"
        style={{ width: 520, alignSelf: 'flex-start', marginTop: 80 }}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="dialog-body" style={{ paddingTop: 14 }}>
          <input
            className="input"
            autoFocus
            placeholder="Ir para módulo…"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value)
              setIndex(0)
            }}
            onKeyDown={(event) => {
              if (event.key === 'Escape') props.onClose()
              if (event.key === 'ArrowDown') {
                event.preventDefault()
                setIndex(Math.min(safeIndex + 1, results.length - 1))
              }
              if (event.key === 'ArrowUp') {
                event.preventDefault()
                setIndex(Math.max(safeIndex - 1, 0))
              }
              if (event.key === 'Enter') choose(safeIndex)
            }}
          />
          <div style={{ maxHeight: 320, overflow: 'auto', marginTop: 6 }}>
            {results.map((module, position) => (
              <button
                key={module.id}
                className={`tree-item ${position === safeIndex ? 'active' : ''}`}
                onClick={() => choose(position)}
              >
                <span className="kind">
                  {MODULE_KIND_LABEL[module.kind].slice(0, 3).toUpperCase()}
                </span>
                <span className="name">{module.name}</span>
              </button>
            ))}
            {results.length === 0 ? (
              <div className="note" style={{ padding: 10 }}>
                Sem correspondências.
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  )
}
