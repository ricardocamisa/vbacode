import { useEffect, useMemo, useState } from 'react'
import {
  AlertCircle,
  AlertTriangle,
  Check,
  CheckCircle2,
  ClipboardCopy,
  Download,
  FileCheck2,
  FileText,
  LockKeyhole,
  ShieldCheck,
  X
} from 'lucide-react'
import { useProject } from '../hooks/useProject'
import type { BackupInfo } from '../../../shared/api'

type HealthLevel = 'ok' | 'attention' | 'critical'

interface HealthCheck {
  id: string
  level: HealthLevel
  title: string
  detail: string
}

const LEVEL_ICON: Record<HealthLevel, React.JSX.Element> = {
  ok: <CheckCircle2 size={16} />,
  attention: <AlertTriangle size={16} />,
  critical: <AlertCircle size={16} />
}

const LEVEL_LABEL: Record<HealthLevel, string> = {
  ok: 'OK',
  attention: 'Atenção',
  critical: 'Crítico'
}

function formatDate(value: number): string {
  return new Intl.DateTimeFormat('pt-PT', { dateStyle: 'short', timeStyle: 'short' }).format(
    new Date(value)
  )
}

function buildReport(
  fileName: string,
  path: string | null,
  checks: HealthCheck[],
  forms: Array<{ name: string; caption?: string; width: number; height: number }>,
  warnings: string[],
  backups: BackupInfo[]
): string {
  const lines = [
    '# VBACODE — Project Health',
    '',
    `Gerado: ${new Date().toLocaleString('pt-PT')}`,
    `Ficheiro: ${fileName}`,
    path ? `Caminho: ${path}` : null,
    '',
    '## Verificações',
    ...checks.map((check) => `- [${LEVEL_LABEL[check.level]}] ${check.title}: ${check.detail}`),
    '',
    '## Formulários',
    forms.length === 0
      ? '- Sem UserForms neste projecto.'
      : forms
          .map(
            (form) =>
              `- ${form.name}: ${form.caption || '(sem caption)'} — ${Math.round(form.width / 20)}×${Math.round(form.height / 20)} pt`
          )
          .join('\n'),
    '',
    '## Avisos',
    warnings.length === 0 ? '- Sem avisos.' : warnings.map((warning) => `- ${warning}`).join('\n'),
    '',
    '## Cópias',
    backups.length === 0
      ? '- Ainda sem cópias; a próxima gravação cria a primeira.'
      : backups
          .map((backup) => `- ${formatDate(backup.createdAt)} · ${backup.fileName}`)
          .join('\n'),
    ''
  ]
  return lines.filter((line): line is string => line !== null).join('\n')
}

export function ProjectHealthDialog({ onClose }: { onClose: () => void }): React.JSX.Element {
  const project = useProject()
  const [backups, setBackups] = useState<BackupInfo[]>([])
  const [backupsError, setBackupsError] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const [copyError, setCopyError] = useState<string | null>(null)
  const [exported, setExported] = useState<string | null>(null)

  useEffect(() => {
    void window.api.project
      .backups()
      .then((items) => {
        setBackups(items)
        setBackupsError(null)
      })
      .catch((reason: unknown) =>
        setBackupsError(reason instanceof Error ? reason.message : 'Falha ao listar cópias.')
      )
  }, [])

  const checks = useMemo<HealthCheck[]>(() => {
    if (!project.project) return []
    const modules = project.project.modules
    const forms = modules.filter((module) => module.kind === 'form')
    const designers = forms.filter((module) => module.form?.hasBinaryDesigner)
    const errors = Array.from(project.diagnostics.values())
      .flat()
      .filter((diagnostic) => diagnostic.severity === 'error').length
    const warnings = Array.from(project.diagnostics.values())
      .flat()
      .filter((diagnostic) => diagnostic.severity === 'warning').length
    const signatures = project.project.signatures
    const projectWarnings = project.warnings

    return [
      {
        id: 'structure',
        level: 'ok',
        title: 'Estrutura OVBA',
        detail: `${modules.length} módulos · code page ${project.project.codePage} · leitura ${project.readMs ?? '—'} ms`
      },
      {
        id: 'write',
        level: 'ok',
        title: 'Gravação verificada',
        detail: 'Cada gravação é relida e comparada antes de substituir o ficheiro original.'
      },
      {
        id: 'forms',
        level: forms.length === 0 || designers.length === forms.length ? 'ok' : 'attention',
        title: 'Designers de formulário',
        detail:
          forms.length === 0
            ? 'Sem UserForms neste projecto.'
            : `${designers.length}/${forms.length} formulários com designer binário preservado; caption e dimensões disponíveis.`
      },
      {
        id: 'signatures',
        level: signatures.length > 0 ? 'attention' : 'ok',
        title: 'Assinatura digital',
        detail:
          signatures.length > 0
            ? `Assinatura detectada (${signatures.join(', ')}). Gravar invalida a assinatura; assine novamente no Excel.`
            : 'Sem assinatura digital detectada.'
      },
      {
        id: 'backups',
        level: 'ok',
        title: 'Versões anteriores',
        detail:
          backups.length > 0
            ? `${backups.length} cópia(s); a mais recente é de ${formatDate(backups[0].createdAt)}.`
            : 'Ainda sem cópias; a próxima gravação cria a primeira versão de segurança.'
      },
      {
        id: 'analysis',
        level: errors > 0 ? 'attention' : warnings > 0 ? 'attention' : 'ok',
        title: 'Análise local',
        detail: `${errors} erro(s), ${warnings} aviso(s). A análise é estática; não substitui compilação no VBE.`
      },
      {
        id: 'warnings',
        level: projectWarnings.length > 0 ? 'attention' : 'ok',
        title: 'Avisos de integridade',
        detail:
          projectWarnings.length > 0
            ? projectWarnings.join(' ')
            : 'Sem bloqueios, ficheiros temporários ou assinaturas pendentes.'
      },
      {
        id: 'runtime',
        level: 'ok',
        title: 'Runtime VBE',
        detail:
          'Compilação e execução reais no Excel estão disponíveis em View → Run / Compile; não são executadas automaticamente.'
      }
    ]
  }, [backups, project])

  const forms = useMemo(
    () =>
      (project.project?.modules ?? [])
        .filter((module) => module.kind === 'form')
        .map((module) => ({
          name: module.name,
          caption: module.form?.caption,
          width: module.form?.width ?? 0,
          height: module.form?.height ?? 0
        })),
    [project.project]
  )

  if (!project.project) return <></>

  const attention = checks.filter((check) => check.level !== 'ok')
  const overall: HealthLevel = attention.some((check) => check.level === 'critical')
    ? 'critical'
    : attention.length > 0
      ? 'attention'
      : 'ok'
  const report = buildReport(
    project.fileName ?? project.project.fileName,
    project.path,
    checks,
    forms,
    project.warnings,
    backups
  )

  const copy = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(report)
      setCopied(true)
      setCopyError(null)
      window.setTimeout(() => setCopied(false), 1800)
    } catch {
      setCopyError('Não foi possível copiar para a área de transferência.')
    }
  }

  const exportReport = async (): Promise<void> => {
    const base = (project.fileName ?? 'project').replace(/\.[^.]+$/, '')
    const path = await window.api.modules.export({
      fileName: `${base}-health.md`,
      text: report,
      title: 'Guardar relatório de saúde',
      filterName: 'Relatório Markdown'
    })
    if (path) {
      setExported(path)
      setCopyError(null)
    }
  }

  return (
    <div className="overlay" onClick={onClose}>
      <div className="dialog health-dialog" onClick={(event) => event.stopPropagation()}>
        <div className="dialog-header">
          <div className="health-heading">
            <ShieldCheck size={18} />
            <h3>Project Health</h3>
            <span className={`health-overall ${overall}`}>
              {LEVEL_ICON[overall]}
              {overall === 'ok' ? 'Verificado' : 'Revisão recomendada'}
            </span>
          </div>
          <button className="icon-btn" onClick={onClose} aria-label="Fechar">
            <X size={15} />
          </button>
        </div>

        <div className="dialog-body">
          <div className="health-summary">
            <div>
              <span className="health-eyebrow">FICHEIRO</span>
              <strong>{project.fileName}</strong>
              <span className="mono health-path">{project.path}</span>
            </div>
            <div className="health-score">
              <strong>
                {checks.filter((check) => check.level === 'ok').length}/{checks.length}
              </strong>
              <span>verificações OK</span>
            </div>
          </div>

          <div className="health-checks">
            {checks.map((check) => (
              <div className={`health-check ${check.level}`} key={check.id}>
                <span className="health-check-icon">{LEVEL_ICON[check.level]}</span>
                <div>
                  <div className="health-check-title">
                    <strong>{check.title}</strong>
                    <span>{LEVEL_LABEL[check.level]}</span>
                  </div>
                  <p>{check.detail}</p>
                </div>
              </div>
            ))}
          </div>

          {forms.length > 0 ? (
            <div className="health-forms">
              <div className="health-section-title">
                <FileText size={13} /> Formulários
              </div>
              {forms.map((form) => (
                <div className="health-form-row" key={form.name}>
                  <span className="mono">{form.name}</span>
                  <span>{form.caption || '(sem caption)'}</span>
                  <span className="mono">
                    {Math.round(form.width / 20)}×{Math.round(form.height / 20)} pt
                  </span>
                </div>
              ))}
            </div>
          ) : null}

          {backupsError ? (
            <div className="health-error">
              <AlertCircle size={14} /> {backupsError}
            </div>
          ) : null}

          {project.warnings.length > 0 ? (
            <div className="health-warnings">
              <div className="health-section-title">
                <LockKeyhole size={13} /> Avisos
              </div>
              {project.warnings.map((warning) => (
                <div key={warning} className="health-warning-row">
                  <AlertTriangle size={12} /> {warning}
                </div>
              ))}
            </div>
          ) : null}

          {copyError ? <div className="health-error">{copyError}</div> : null}
          {exported ? (
            <div className="health-exported">
              <Check size={14} /> Relatório exportado para <span className="mono">{exported}</span>
            </div>
          ) : null}
        </div>

        <div className="health-actions">
          <button className="btn" onClick={() => void copy()}>
            <ClipboardCopy size={13} /> {copied ? 'Copiado' : 'Copiar relatório'}
          </button>
          <button className="btn primary" onClick={() => void exportReport()}>
            <Download size={13} /> Exportar .md
          </button>
          <div className="spacer" />
          <span className="health-footnote">
            <FileCheck2 size={13} /> verificação no momento da gravação
          </span>
        </div>
      </div>
    </div>
  )
}
