/** Shared diagnostic types (framework-free). */

import type { SourceRange } from './lexer'

export type DiagnosticSeverity = 'error' | 'warning' | 'info' | 'hint'

export interface Diagnostic {
  severity: DiagnosticSeverity
  /** Stable code, e.g. `VB001`. */
  code: string
  message: string
  range: SourceRange
  /** Optional extra detail shown in the Problems panel. */
  detail?: string
  /** Origin: static analysis or a specific linter. */
  source: string
  /** True when the diagnostic comes from the built-in VBA analyser (not AI). */
  quickFix?: string
}

export function compareSeverity(a: DiagnosticSeverity, b: DiagnosticSeverity): number {
  const order: Record<DiagnosticSeverity, number> = { error: 0, warning: 1, info: 2, hint: 3 }
  return order[a] - order[b]
}
