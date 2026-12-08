import { useEffect, useMemo, useState } from 'react'
import { AlertTriangle, CheckCircle2, Hammer, Loader2, Play, RefreshCw, X } from 'lucide-react'
import type { VbeRunResult, VbeStatus } from '../../../shared/api'
import type { VbaProject } from '../../../core/vba/model'
import { listRunnableMacros } from '../../../core/vba/runtime'
import { useI18n } from '../i18n'

interface RunDialogProps {
  project: VbaProject
  blockingErrors: number
  onSave: () => Promise<boolean>
  onLog: (line: string) => void
  onClose: () => void
}

type Running = 'compile' | 'run' | null

export function RunDialog(props: RunDialogProps): React.JSX.Element {
  const { t } = useI18n()
  const macros = useMemo(() => listRunnableMacros(props.project), [props.project])
  const [selected, setSelected] = useState(macros[0]?.qualified ?? '')
  const [status, setStatus] = useState<VbeStatus | null>(null)
  const [statusError, setStatusError] = useState<string | null>(null)
  const [running, setRunning] = useState<Running>(null)
  const [result, setResult] = useState<VbeRunResult | null>(null)

  const refreshStatus = (): void => {
    setStatus(null)
    setStatusError(null)
    void window.api.vbe
      .status()
      .then(setStatus)
      .catch((reason: unknown) =>
        setStatusError(reason instanceof Error ? reason.message : t('run.excelError'))
      )
  }

  useEffect(() => {
    let cancelled = false
    window.api.vbe
      .status()
      .then((value) => {
        if (!cancelled) setStatus(value)
      })
      .catch((reason: unknown) => {
        if (!cancelled)
          setStatusError(reason instanceof Error ? reason.message : t('run.excelError'))
      })
    return () => {
      cancelled = true
    }
  }, [t])

  const blocked = props.blockingErrors > 0
  const available = Boolean(status?.available)
  const canRun = available && !running && !blocked && Boolean(selected)

  const execute = async (mode: 'compile' | 'run'): Promise<void> => {
    if (!available || blocked || running) return
    setRunning(mode)
    setResult(null)
    props.onLog(mode === 'compile' ? t('run.compileLog') : t('run.runLog', { macro: selected }))
    try {
      const saved = await props.onSave()
      if (!saved) {
        props.onLog(t('run.canceledLog'))
        return
      }
      const response = await window.api.vbe.run({
        mode,
        ...(mode === 'run' ? { macro: selected } : {})
      })
      setResult(response)
      props.onLog(`[VBE] ${response.ok ? 'OK' : 'ERRO'} (${response.code}) ${response.message}`)
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : t('run.bridgeError')
      props.onLog(`[VBE] ERRO ${message}`)
      setResult({
        ok: false,
        mode,
        code: 'VBE_BRIDGE_ERROR',
        message,
        durationMs: 0
      })
    } finally {
      setRunning(null)
    }
  }

  return (
    <div className="overlay" onClick={props.onClose}>
      <div className="dialog run-dialog" onClick={(event) => event.stopPropagation()}>
        <div className="dialog-header">
          <h3>{t('run.title')}</h3>
          <button className="icon-btn" onClick={props.onClose} title={t('run.close')}>
            <X size={15} />
          </button>
        </div>
        <div className="dialog-body">
          <div className="run-status">
            <span className={`run-dot ${available ? 'online' : 'offline'}`} />
            <span>{status ? status.message : statusError ? statusError : t('run.contacting')}</span>
            <button className="icon-btn" onClick={refreshStatus} title={t('run.recheck')}>
              <RefreshCw size={13} />
            </button>
          </div>

          {status?.available ? (
            <>
              <fieldset>
                <legend>{t('run.compile')}</legend>
                <p className="run-help">{t('run.compileHelp')}</p>
                <button
                  className="btn"
                  disabled={!available || blocked || Boolean(running)}
                  onClick={() => void execute('compile')}
                >
                  {running === 'compile' ? (
                    <Loader2 size={13} className="spin" />
                  ) : (
                    <Hammer size={13} />
                  )}
                  {t('run.compileButton')}
                </button>
              </fieldset>

              <fieldset>
                <legend>{t('run.runMacro')}</legend>
                {macros.length === 0 ? (
                  <p className="run-help">{t('run.noMacros')}</p>
                ) : (
                  <>
                    <label className="run-label" htmlFor="run-macro">
                      {t('run.macro')}
                    </label>
                    <select
                      id="run-macro"
                      className="run-select"
                      value={selected}
                      onChange={(event) => setSelected(event.target.value)}
                      disabled={Boolean(running)}
                    >
                      {macros.map((macro) => (
                        <option key={macro.qualified} value={macro.qualified}>
                          {macro.qualified} — {macro.signature}
                        </option>
                      ))}
                    </select>
                    <p className="run-help">{t('run.runHelp')}</p>
                    <button
                      className="btn primary"
                      disabled={!canRun}
                      onClick={() => void execute('run')}
                    >
                      {running === 'run' ? (
                        <Loader2 size={13} className="spin" />
                      ) : (
                        <Play size={13} />
                      )}
                      {t('run.runButton')}
                    </button>
                  </>
                )}
              </fieldset>

              {blocked ? (
                <div className="run-banner warning">
                  <AlertTriangle size={14} />
                  <span>{t('run.blocked', { count: props.blockingErrors })}</span>
                </div>
              ) : null}

              {result ? (
                <div className={`run-banner ${result.ok ? 'success' : 'danger'}`}>
                  {result.ok ? <CheckCircle2 size={14} /> : <AlertTriangle size={14} />}
                  <span>
                    {result.message} <span className="run-meta">{result.durationMs} ms</span>
                  </span>
                </div>
              ) : null}
            </>
          ) : (
            <div className="run-banner warning">
              <AlertTriangle size={14} />
              <span>{t('run.unavailable')}</span>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
