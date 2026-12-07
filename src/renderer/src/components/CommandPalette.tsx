import { useMemo, useState } from 'react'
import { Command } from 'lucide-react'

export interface CommandAction {
  id: string
  label: string
  detail?: string
  shortcut?: string
  run: () => void
}

interface CommandPaletteProps {
  actions: CommandAction[]
  onClose: () => void
}

export function CommandPalette(props: CommandPaletteProps): React.JSX.Element {
  const [query, setQuery] = useState('')
  const [index, setIndex] = useState(0)

  const results = useMemo(() => {
    const lower = query.trim().toLowerCase()
    if (!lower) return props.actions
    return props.actions.filter(
      (action) =>
        action.label.toLowerCase().includes(lower) || action.detail?.toLowerCase().includes(lower)
    )
  }, [props.actions, query])

  const safeIndex = results.length > 0 ? Math.min(index, results.length - 1) : 0

  const choose = (position: number): void => {
    const action = results[position]
    if (!action) return
    props.onClose()
    action.run()
  }

  return (
    <div className="overlay" onClick={props.onClose}>
      <div className="dialog command-palette" onClick={(event) => event.stopPropagation()}>
        <div className="quick-open-input-wrap">
          <Command size={15} className="quick-open-prefix" />
          <input
            className="input quick-open-input"
            autoFocus
            placeholder="Executar comando…"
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
        </div>
        <div className="quick-open-results">
          {results.map((action, position) => (
            <button
              key={action.id}
              className={`quick-open-row ${position === safeIndex ? 'active' : ''}`}
              onClick={() => choose(position)}
            >
              <span className="quick-open-main">
                <span className="quick-open-title">{action.label}</span>
                {action.detail ? <span className="quick-open-detail">{action.detail}</span> : null}
              </span>
              {action.shortcut ? <kbd>{action.shortcut}</kbd> : null}
            </button>
          ))}
          {results.length === 0 ? (
            <div className="quick-open-empty">Nenhum comando corresponde.</div>
          ) : null}
        </div>
        <div className="quick-open-footer">
          <span>{results.length} comandos</span>
          <span>↑↓ navegar · Enter executar · Esc fechar</span>
        </div>
      </div>
    </div>
  )
}
