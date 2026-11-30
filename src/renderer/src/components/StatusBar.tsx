import type { VbaProject } from '../../../core/vba/model'
import { MODULE_KIND_LABEL } from '../../../core/vba/model'
import type { Diagnostic } from '../../../core/vba/analysis/diagnostics'

interface StatusBarProps {
  project: VbaProject | null
  activeName?: string
  activeKind?: keyof typeof MODULE_KIND_LABEL
  path: string | null
  cursor: { line: number; column: number }
  dirtyCount: number
  diagnostics: Map<string, Diagnostic[]>
  analysisMs: number | null
  saveMs: number | null
  readMs: number | null
  status: string
}

export function StatusBar(props: StatusBarProps): React.JSX.Element {
  const errors = Array.from(props.diagnostics.values()).reduce(
    (count, list) => count + list.filter((item) => item.severity === 'error').length,
    0
  )
  const warnings = Array.from(props.diagnostics.values()).reduce(
    (count, list) => count + list.filter((item) => item.severity === 'warning').length,
    0
  )
  return (
    <footer className="statusbar">
      <span>{props.project ? `${props.project.modules.length} módulos` : 'Sem projecto'}</span>
      <span>{props.project?.codePage ? `CP${props.project.codePage}` : 'CP—'}</span>
      {props.activeName ? (
        <span>
          {props.activeName} · {props.activeKind ? MODULE_KIND_LABEL[props.activeKind] : ''}
        </span>
      ) : null}
      <span>
        Ln {props.cursor.line}, Col {props.cursor.column}
      </span>
      <div className="spacer" />
      {props.analysisMs !== null ? <span>análise {props.analysisMs} ms</span> : null}
      {props.readMs !== null ? <span>leitura {props.readMs} ms</span> : null}
      {props.saveMs !== null ? <span>gravação {props.saveMs} ms</span> : null}
      {errors > 0 ? <span style={{ color: 'var(--danger)' }}>{errors} erros</span> : null}
      {warnings > 0 ? <span style={{ color: 'var(--warning)' }}>{warnings} avisos</span> : null}
      <span className={props.dirtyCount > 0 ? 'dirty' : 'ok'}>
        {!props.project
          ? 'Pronto'
          : props.dirtyCount > 0
            ? `${props.dirtyCount} por guardar`
            : 'Guardado'}
      </span>
      {props.path ? (
        <span
          style={{
            maxWidth: 380,
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap'
          }}
          title={props.path}
        >
          {props.path}
        </span>
      ) : null}
    </footer>
  )
}
