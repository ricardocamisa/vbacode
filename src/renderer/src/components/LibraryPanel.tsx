import { useMemo, useState } from 'react'
import { BookOpen, ChevronDown, Code2, FilePlus2, Search, Terminal } from 'lucide-react'
import {
  libraryCategories,
  searchLibrary,
  type LibraryEntry,
  type LibraryKind
} from '../../../core/vba/library'

interface LibraryPanelProps {
  hasProject: boolean
  onInsertSnippet: (code: string) => void
  onUseTemplate: (entry: LibraryEntry) => void
}

export function LibraryPanel({
  hasProject,
  onInsertSnippet,
  onUseTemplate
}: LibraryPanelProps): React.JSX.Element {
  const [kind, setKind] = useState<LibraryKind>('snippet')
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState<string>('all')
  const [expanded, setExpanded] = useState<string | null>(null)

  const categories = useMemo(() => libraryCategories(kind), [kind])
  const entries = useMemo(() => {
    const found = searchLibrary(query, kind)
    return category === 'all' ? found : found.filter((entry) => entry.category === category)
  }, [query, kind, category])

  return (
    <aside className="sidebar library-panel">
      <div className="library-head">
        <div>
          <span className="ribbon-eyebrow">
            <BookOpen size={12} /> Biblioteca
          </span>
          <strong>Offline, incluída</strong>
        </div>
        <span className="library-count">{entries.length}</span>
      </div>

      <div className="library-search">
        <Search size={13} />
        <input
          value={query}
          placeholder="Procurar por título ou etiqueta"
          onChange={(event) => setQuery(event.target.value)}
        />
      </div>

      <div className="library-segments">
        <button
          className={kind === 'snippet' ? 'active' : ''}
          onClick={() => {
            setKind('snippet')
            setCategory('all')
          }}
        >
          <Terminal size={12} /> Snippets
        </button>
        <button
          className={kind === 'template' ? 'active' : ''}
          onClick={() => {
            setKind('template')
            setCategory('all')
          }}
        >
          <FilePlus2 size={12} /> Templates
        </button>
      </div>

      <div className="library-categories">
        <button className={category === 'all' ? 'active' : ''} onClick={() => setCategory('all')}>
          Tudo
        </button>
        {categories.map((item) => (
          <button
            key={item}
            className={category === item ? 'active' : ''}
            onClick={() => setCategory(item)}
          >
            {item}
          </button>
        ))}
      </div>

      <div className="library-list">
        {entries.length === 0 ? (
          <div className="library-empty">
            <Code2 size={20} />
            <p>Nenhuma entrada corresponde à procura.</p>
          </div>
        ) : (
          entries.map((entry) => {
            const open = expanded === entry.id
            return (
              <article key={entry.id} className={`library-item ${open ? 'open' : ''}`}>
                <button
                  className="library-item-head"
                  onClick={() => setExpanded(open ? null : entry.id)}
                >
                  <span className="library-item-title">
                    <strong>{entry.title}</strong>
                    <span className="library-item-category">{entry.category}</span>
                  </span>
                  <ChevronDown size={14} className={open ? 'rotated' : ''} />
                </button>
                <p className="library-item-summary">{entry.summary}</p>
                {open ? (
                  <>
                    <pre className="library-code">{entry.code.trimEnd()}</pre>
                    <div className="library-item-actions">
                      {entry.kind === 'snippet' ? (
                        <button
                          className="btn primary small"
                          disabled={!hasProject}
                          onClick={() => onInsertSnippet(entry.code)}
                        >
                          Inserir no cursor
                        </button>
                      ) : (
                        <button
                          className="btn primary small"
                          disabled={!hasProject}
                          onClick={() => onUseTemplate(entry)}
                        >
                          Criar módulo
                        </button>
                      )}
                      <span className="library-hint">
                        {entry.kind === 'snippet'
                          ? 'Aplica-se ao módulo activo'
                          : `Novo módulo: ${entry.suggestedName ?? entry.title}`}
                      </span>
                    </div>
                  </>
                ) : null}
              </article>
            )
          })
        )}
      </div>
    </aside>
  )
}
