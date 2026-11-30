import { ChevronDown, ChevronUp } from 'lucide-react'
import type { Diagnostic } from '../../../core/vba/analysis/diagnostics'
import type { VbaProject } from '../../../core/vba/model'

interface ProblemsPanelProps {
  project: VbaProject | null
  diagnostics: Map<string, Diagnostic[]>
  collapsed: boolean
  onToggle: () => void
  onReveal: (moduleId: string, line: number, column: number) => void
}

export function ProblemsPanel(props: ProblemsPanelProps): React.JSX.Element {
  const rows: Array<{ moduleId: string; moduleName: string; diagnostic: Diagnostic }> = []
  if (props.project) {
    for (const module of props.project.modules) {
      const list = props.diagnostics.get(module.id)
      if (!list) continue
      for (const diagnostic of list)
        rows.push({ moduleId: module.id, moduleName: module.name, diagnostic })
    }
  }
  rows.sort((a, b) => {
    const weight = { error: 0, warning: 1, info: 2, hint: 3 }
    return (
      weight[a.diagnostic.severity] - weight[b.diagnostic.severity] ||
      a.diagnostic.range.start.line - b.diagnostic.range.start.line
    )
  })
  const counts = rows.reduce(
    (acc, row) => {
      acc[row.diagnostic.severity]++
      return acc
    },
    { error: 0, warning: 0, info: 0, hint: 0 }
  )

  return (
    <section className="panel" style={{ height: props.collapsed ? 32 : undefined }}>
      <div className="panel-header">
        <span>Problemas</span>
        <span style={{ color: 'var(--danger)' }}>{counts.error} erros</span>
        <span style={{ color: 'var(--warning)' }}>{counts.warning} avisos</span>
        <span>{counts.info + counts.hint} sugestões</span>
        <div className="spacer" />
        <button
          className="icon-btn"
          onClick={props.onToggle}
          title={props.collapsed ? 'Expandir' : 'Recolher'}
        >
          {props.collapsed ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
        </button>
      </div>
      {!props.collapsed ? (
        <div className="panel-body">
          {rows.length === 0 ? (
            <div className="note" style={{ padding: '10px' }}>
              Sem problemas detectados pela análise estática local.
            </div>
          ) : (
            rows.map((row, index) => (
              <button
                key={`${row.moduleId}-${row.diagnostic.code}-${row.diagnostic.range.start.line}-${index}`}
                className="problem"
                onClick={() =>
                  props.onReveal(
                    row.moduleId,
                    row.diagnostic.range.start.line,
                    row.diagnostic.range.start.column
                  )
                }
                title={row.diagnostic.detail ?? row.diagnostic.message}
              >
                <span className={`sev ${row.diagnostic.severity}`}>
                  {row.diagnostic.severity.toUpperCase()}
                </span>
                <span className="msg">{row.diagnostic.message}</span>
                <span className="where">
                  {row.moduleName}:{row.diagnostic.range.start.line} [{row.diagnostic.code}]
                </span>
              </button>
            ))
          )}
        </div>
      ) : null}
    </section>
  )
}
