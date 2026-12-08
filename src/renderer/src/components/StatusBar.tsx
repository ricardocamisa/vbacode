import type { VbaProject } from '../../../core/vba/model'
import { MODULE_KIND_LABEL } from '../../../core/vba/model'
import type { Diagnostic } from '../../../core/vba/analysis/diagnostics'
import { useI18n } from '../i18n'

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

const STATUS_LABEL: Record<string, string> = {
  empty: '',
  loading: 'loading',
  ready: 'ready',
  error: 'error'
}

export function StatusBar(props: StatusBarProps): React.JSX.Element {
  const { t } = useI18n()
  const errors = Array.from(props.diagnostics.values()).reduce(
    (count, list) => count + list.filter((item) => item.severity === 'error').length,
    0
  )
  const warnings = Array.from(props.diagnostics.values()).reduce(
    (count, list) => count + list.filter((item) => item.severity === 'warning').length,
    0
  )
  const statusLabel = STATUS_LABEL[props.status]
    ? t(`status.${STATUS_LABEL[props.status]}`)
    : props.status
  return (
    <footer className="statusbar">
      <span>
        {props.project
          ? t('status.modules', { count: props.project.modules.length })
          : t('common.noProject')}
      </span>
      <span>{props.project?.codePage ? `CP${props.project.codePage}` : 'CP—'}</span>
      {props.activeName ? (
        <span>
          {props.activeName} · {props.activeKind ? MODULE_KIND_LABEL[props.activeKind] : ''}
        </span>
      ) : null}
      {props.project ? (
        <span>
          Ln {props.cursor.line}, Col {props.cursor.column}
        </span>
      ) : null}
      {statusLabel ? (
        <span className="status-message" title={props.status}>
          {statusLabel}
        </span>
      ) : null}
      <div className="spacer" />
      {props.analysisMs !== null ? (
        <span>{t('status.analysis', { ms: props.analysisMs })}</span>
      ) : null}
      {props.readMs !== null ? <span>{t('status.read', { ms: props.readMs })}</span> : null}
      {props.saveMs !== null ? <span>{t('status.save', { ms: props.saveMs })}</span> : null}
      {errors > 0 ? (
        <span style={{ color: 'var(--danger)' }}>{t('status.errors', { count: errors })}</span>
      ) : null}
      {warnings > 0 ? (
        <span style={{ color: 'var(--warning)' }}>{t('status.warnings', { count: warnings })}</span>
      ) : null}
      <span className={props.dirtyCount > 0 ? 'dirty' : 'ok'}>
        {!props.project
          ? t('status.clean')
          : props.dirtyCount > 0
            ? t('status.dirty', { count: props.dirtyCount })
            : t('status.saved')}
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
