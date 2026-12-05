import { useState } from 'react'
import { AlertCircle, AlertTriangle, ChevronDown, ChevronUp, Info, Lightbulb } from 'lucide-react'
import type { Diagnostic } from '../../../core/vba/analysis/diagnostics'
import type { VbaProject } from '../../../core/vba/model'

interface ProblemsPanelProps {
  project: VbaProject | null
  diagnostics: Map<string, Diagnostic[]>
  status: string
  runtimeLog: string[]
  collapsed: boolean
  height: number
  onToggle: () => void
  onReveal: (moduleId: string, line: number, column: number) => void
}

const SEVERITY_ICON: Record<Diagnostic['severity'], React.JSX.Element> = {
  error: <AlertCircle size={12} />,
  warning: <AlertTriangle size={12} />,
  info: <Info size={12} />,
  hint: <Lightbulb size={12} />
}

export function ProblemsPanel(props: ProblemsPanelProps): React.JSX.Element {
  const [tab, setTab] = useState<'output' | 'problems'>('output')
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
  const displayRows =
    tab === 'problems'
      ? rows.filter(
          (row) => row.diagnostic.severity === 'error' || row.diagnostic.severity === 'warning'
        )
      : rows

  return (
    <section
      className={`console ${props.collapsed ? 'collapsed' : ''}`}
      style={{ height: props.collapsed ? 35 : props.height }}
    >
      <div className="console-header">
        <button
          className={`console-tab ${tab === 'output' ? 'active' : ''}`}
          onClick={() => setTab('output')}
        >
          Output <span className="console-count">{rows.length}</span>
        </button>
        <button
          className={`console-tab ${tab === 'problems' ? 'active' : ''}`}
          onClick={() => setTab('problems')}
        >
          Problems <span className="console-count">{counts.error + counts.warning}</span>
        </button>
        <div className="spacer" />
        <button
          className="icon-btn console-action"
          onClick={props.onToggle}
          title={props.collapsed ? 'Expand console' : 'Collapse console'}
        >
          {props.collapsed ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
        </button>
      </div>
      {!props.collapsed ? (
        <div className="console-body">
          {tab === 'output' ? (
            <div className="console-line console-status">
              <span className="console-source">[VBA]</span>
              <Info size={12} className="console-info" />
              <span className="console-message">
                {props.project ? props.status : 'No VBA project loaded.'}
              </span>
              {props.project ? (
                <span className="console-location">
                  {props.project.modules.length} modules · code page {props.project.codePage}
                </span>
              ) : null}
            </div>
          ) : null}
          {tab === 'output'
            ? props.runtimeLog.map((line, index) => (
                <div className="console-line console-muted" key={`${index}-${line}`}>
                  <span className="console-source">[VBE]</span>
                  <Info size={12} className="console-info" />
                  <span className="console-message">{line}</span>
                </div>
              ))
            : null}
          {displayRows.length === 0 ? (
            <div className="console-line console-muted">
              <span className="console-source">[VBA]</span>
              <Info size={12} className="console-info" />
              <span className="console-message">
                {props.project
                  ? 'No problems detected by the local static analysis.'
                  : 'Open a project to run the local analysis.'}
              </span>
            </div>
          ) : (
            displayRows.map((row, index) => (
              <button
                key={`${row.moduleId}-${row.diagnostic.code}-${row.diagnostic.range.start.line}-${index}`}
                className={`console-line console-problem ${row.diagnostic.severity}`}
                onClick={() =>
                  props.onReveal(
                    row.moduleId,
                    row.diagnostic.range.start.line,
                    row.diagnostic.range.start.column
                  )
                }
                title={row.diagnostic.detail ?? row.diagnostic.message}
              >
                <span className="console-source">[{row.diagnostic.code}]</span>
                <span className={`console-severity ${row.diagnostic.severity}`}>
                  {SEVERITY_ICON[row.diagnostic.severity]}
                </span>
                <span className="console-message">{row.diagnostic.message}</span>
                <span className="console-location">
                  {row.moduleName}:{row.diagnostic.range.start.line}
                </span>
              </button>
            ))
          )}
        </div>
      ) : null}
    </section>
  )
}
