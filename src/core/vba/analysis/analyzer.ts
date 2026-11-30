/**
 * Static analysis for VBA modules: diagnostics, folding, completion,
 * signature help, hover and document symbols. Everything here runs offline.
 */

import type { Diagnostic, DiagnosticSeverity } from './diagnostics'
import type { SourcePosition, SourceRange, Token } from './lexer'
import { tokenize, VBA_KEYWORDS } from './lexer'
import {
  parseModule,
  splitStatements,
  wordAt,
  memberAccessContext,
  offsetAt,
  positionAt,
  type ModuleAst,
  type ProcedureInfo,
  type SymbolInfo,
  type ReferenceInfo
} from './parser'
import {
  VBA_FUNCTIONS,
  VBA_CONSTANTS,
  VBA_BUILTIN_OBJECTS,
  VBA_KEYWORD_DOCS,
  VBA_TYPE_NAMES
} from './builtins'

export const ANALYSIS_SOURCE = 'vba-analyser'

/** Names Excel/VBA exposes without an explicit declaration. */
export const GLOBAL_IDENTIFIERS = new Set(
  [
    'application',
    'activesheet',
    'activecell',
    'activeworkbook',
    'activewindow',
    'selection',
    'thisworkbook',
    'workbooks',
    'worksheets',
    'sheets',
    'range',
    'cells',
    'rows',
    'columns',
    'names',
    'err',
    'debug',
    'screen',
    'clipboard',
    'forms',
    'load',
    'unload',
    'vba',
    'vbaproject',
    'me',
    'userform',
    'macros',
    'module1'
  ].map((name) => name.toLowerCase())
)

const LIFECYCLE_EVENTS = new Set([
  'class_initialize',
  'class_terminate',
  'userform_initialize',
  'userform_terminate',
  'userform_activate',
  'userform_deactivate',
  'userform_queryclose',
  'userform_resize',
  'workbook_open',
  'workbook_beforeclose',
  'workbook_activate',
  'workbook_deactivate',
  'worksheet_change',
  'worksheet_activate',
  'worksheet_selectionchange',
  'worksheet_beforedoubleclick',
  'worksheet_beforerightclick',
  'worksheet_calculate',
  'auto_open',
  'auto_close'
])

function rangeForToken(token: Token): SourceRange {
  return token.range
}

function lineRange(line: number, startColumn = 1, endColumn = 1): SourceRange {
  return { start: { line, column: startColumn }, end: { line, column: endColumn } }
}

function lower(value: string): string {
  return value.toLowerCase()
}

export interface AnalyzeOptions {
  optionExplicit?: boolean
  /** Names visible from other modules in the same VBA project. */
  projectNames?: Iterable<string>
}

/** Runs all static checks and returns diagnostics for a single module. */
export function analyzeModule(
  source: string,
  ast?: ModuleAst,
  options?: AnalyzeOptions
): Diagnostic[] {
  const moduleAst = ast ?? parseModule(source)
  const diagnostics: Diagnostic[] = []
  const effectiveOptionExplicit = options?.optionExplicit ?? moduleAst.optionExplicit
  const projectNames = new Set(Array.from(options?.projectNames ?? [], (name) => lower(name)))

  // 1. Unbalanced blocks.
  for (const block of moduleAst.blocks) {
    if (block.closed) continue
    const label = blockLabel(block.kind)
    diagnostics.push({
      severity: 'error',
      code: 'VB001',
      message: `Bloco ${label} aberto na linha ${block.startLine} sem fecho correspondente.`,
      range: block.startRange,
      source: ANALYSIS_SOURCE
    })
  }

  // 2. Nested procedures (a Sub inside another Sub is illegal in VBA).
  for (const procedure of moduleAst.procedures) {
    const nested = moduleAst.procedures.filter(
      (candidate) =>
        candidate !== procedure &&
        candidate.line > procedure.line &&
        candidate.line < procedure.bodyRange.end.line
    )
    for (const inner of nested) {
      diagnostics.push({
        severity: 'error',
        code: 'VB002',
        message: `O procedimento "${inner.name}" está declarado dentro de "${procedure.name}". Em VBA os procedimentos têm de ser declarados ao nível do módulo.`,
        range: inner.selectionRange,
        source: ANALYSIS_SOURCE
      })
    }
  }

  // 3. Duplicate module-level declarations.
  const moduleSymbols = moduleAst.symbols.filter((symbol) => symbol.scope === 'module')
  const seenModule = new Map<string, SymbolInfo>()
  for (const symbol of moduleSymbols) {
    const key = `${symbol.kind === 'procedure' || symbol.kind === 'function' || symbol.kind === 'property' ? 'proc' : symbol.kind}:${lower(symbol.name)}`
    const existing = seenModule.get(key)
    if (existing) {
      diagnostics.push({
        severity: 'error',
        code: 'VB003',
        message: `Declaração duplicada de "${symbol.name}" (já declarada na linha ${existing.line}).`,
        range: symbol.selectionRange,
        source: ANALYSIS_SOURCE
      })
    } else {
      seenModule.set(key, symbol)
    }
  }

  // 4. Duplicate locals / parameters inside a procedure.
  for (const procedure of moduleAst.procedures) {
    const locals = moduleAst.symbols.filter(
      (symbol) => symbol.scope === 'procedure' && symbol.containerName === procedure.name
    )
    const seen = new Map<string, SymbolInfo>()
    for (const param of procedure.params ?? []) {
      const key = lower(param.name)
      const existing = seen.get(key)
      if (existing) {
        diagnostics.push({
          severity: 'error',
          code: 'VB012',
          message: `O parâmetro "${param.name}" está duplicado neste procedimento (já declarado na linha ${existing.line}).`,
          range: param.range,
          source: ANALYSIS_SOURCE
        })
        continue
      }
      seen.set(key, {
        ...procedure,
        name: param.name,
        kind: 'parameter',
        selectionRange: param.range,
        line: param.range.start.line
      })
    }
    for (const local of locals) {
      const key = lower(local.name)
      const existing = seen.get(key)
      if (existing) {
        diagnostics.push({
          severity: 'warning',
          code: 'VB004',
          message: `"${local.name}" já está declarada neste procedimento (linha ${existing.line}).`,
          range: local.selectionRange,
          source: ANALYSIS_SOURCE
        })
      } else {
        seen.set(key, local)
      }
    }
  }

  // 5. Undeclared assignment targets under Option Explicit.
  if (effectiveOptionExplicit) {
    const moduleNames = new Set(moduleSymbols.map((symbol) => lower(symbol.name)))
    const procedureNames = new Set(moduleAst.procedures.map((procedure) => lower(procedure.name)))
    for (const reference of moduleAst.references) {
      if (!reference.isAssignment) continue
      const name = lower(reference.name)
      if (moduleNames.has(name) || procedureNames.has(name)) continue
      if (projectNames.has(name)) continue
      if (isGlobalName(name)) continue
      if (isDeclaredLocal(moduleAst, reference)) continue
      if (isBuiltinName(name)) continue
      diagnostics.push({
        severity: 'error',
        code: 'VB005',
        message: `Variável "${reference.name}" não declarada (Option Explicit activo).`,
        range: reference.range,
        detail:
          'Adicione Dim/Private/Public ou corrija o nome. Desactivar Option Explicit é possível mas desaconselhado.',
        source: ANALYSIS_SOURCE
      })
    }
  }

  // 6. Unused locals and parameters.
  const useCounts = new Map<string, Map<string, number>>()
  for (const reference of moduleAst.references) {
    if (!reference.procedureName) continue
    const procedureKey = lower(reference.procedureName)
    let counts = useCounts.get(procedureKey)
    if (!counts) {
      counts = new Map()
      useCounts.set(procedureKey, counts)
    }
    const nameKey = lower(reference.name)
    counts.set(nameKey, (counts.get(nameKey) ?? 0) + 1)
  }
  for (const procedure of moduleAst.procedures) {
    if (LIFECYCLE_EVENTS.has(lower(procedure.name))) continue
    const counts = useCounts.get(lower(procedure.name))
    const locals = moduleAst.symbols.filter(
      (symbol) =>
        symbol.scope === 'procedure' &&
        symbol.containerName === procedure.name &&
        symbol.kind === 'variable'
    )
    for (const local of locals) {
      const uses = counts?.get(lower(local.name)) ?? 0
      if (uses === 0) {
        diagnostics.push({
          severity: 'info',
          code: 'VB006',
          message: `Variável local "${local.name}" declarada mas nunca utilizada.`,
          range: local.selectionRange,
          source: ANALYSIS_SOURCE
        })
      }
    }
  }

  // 7. Assignment to a constant.
  const constants = moduleAst.symbols.filter((symbol) => symbol.kind === 'constant')
  for (const reference of moduleAst.references) {
    if (!reference.isAssignment) continue
    const match = constants.find((constant) => lower(constant.name) === lower(reference.name))
    if (match) {
      diagnostics.push({
        severity: 'error',
        code: 'VB007',
        message: `Não é possível atribuir um valor à constante "${match.name}".`,
        range: reference.range,
        source: ANALYSIS_SOURCE
      })
    }
  }

  // 8. Shadowing module variables with locals.
  const moduleVariables = new Set(
    moduleAst.symbols
      .filter((symbol) => symbol.scope === 'module' && symbol.kind === 'variable')
      .map((symbol) => lower(symbol.name))
  )
  for (const symbol of moduleAst.symbols) {
    if (symbol.scope !== 'procedure' || symbol.kind !== 'variable') continue
    if (moduleVariables.has(lower(symbol.name))) {
      diagnostics.push({
        severity: 'hint',
        code: 'VB008',
        message: `"${symbol.name}" oculta uma variável de módulo com o mesmo nome.`,
        range: symbol.selectionRange,
        source: ANALYSIS_SOURCE
      })
    }
  }

  // 9. Unterminated strings (lexer marks them as unknown).
  for (const token of moduleAst.tokens) {
    if (token.kind === 'unknown' && token.text.startsWith('"')) {
      diagnostics.push({
        severity: 'error',
        code: 'VB009',
        message: 'String não terminada.',
        range: token.range,
        source: ANALYSIS_SOURCE
      })
    }
  }

  // 9b. Unreachable statements after an unconditional procedure exit.
  diagnoseUnreachable(moduleAst, diagnostics)

  // 10. Missing Option Explicit (module-wide hint, only once).
  if (!moduleAst.optionExplicit) {
    diagnostics.push({
      severity: 'hint',
      code: 'VB010',
      message: 'Option Explicit não está definido neste módulo.',
      range: lineRange(1),
      detail:
        'Option Explicit obriga à declaração de todas as variáveis e evita erros difíceis de diagnosticar.',
      source: ANALYSIS_SOURCE
    })
  }

  return diagnostics.sort((a, b) => a.range.start.line - b.range.start.line)
}

function isProcedureExit(statement: Token[]): boolean {
  if (statement[0]?.text.toLowerCase() !== 'exit') return false
  return ['sub', 'function', 'property'].includes(statement[1]?.text.toLowerCase() ?? '')
}

function isProcedureEnd(statement: Token[]): boolean {
  return (
    statement[0]?.text.toLowerCase() === 'end' &&
    ['sub', 'function', 'property'].includes(statement[1]?.text.toLowerCase() ?? '')
  )
}

function isUnconditionalEnd(statement: Token[]): boolean {
  if (statement.length !== 1 || statement[0].text.toLowerCase() !== 'end') return false
  return true
}

function diagnoseUnreachable(ast: ModuleAst, diagnostics: Diagnostic[]): void {
  const lineByNumber = new Map(ast.lines.map((line) => [line.line, line]))
  for (const procedure of ast.procedures) {
    let terminated = false
    let reported = false
    const lastLine = procedure.bodyRange.end.line
    for (let lineNumber = procedure.line + 1; lineNumber < lastLine; lineNumber++) {
      const line = lineByNumber.get(lineNumber)
      if (!line || line.tokens.length === 0) continue
      const hasLabel = line.tokens[0].kind === 'identifier' && line.tokens[1]?.text === ':'
      if (hasLabel) terminated = false
      for (const statement of splitStatements(line.tokens)) {
        if (statement.length === 0) continue
        if (isProcedureEnd(statement)) {
          terminated = false
          continue
        }
        if (terminated && !reported) {
          diagnostics.push({
            severity: 'warning',
            code: 'VB013',
            message: `Código inacessível depois de uma saída incondicional de "${procedure.name}".`,
            range: statement[0].range,
            source: ANALYSIS_SOURCE
          })
          reported = true
        }
        if (isProcedureExit(statement) || isUnconditionalEnd(statement)) terminated = true
      }
    }
  }
}

export interface ProjectAnalysisInput {
  id: string
  name: string
  content: string
}

/**
 * Parses every module once, builds a project-wide symbol index and analyses
 * each module with cross-module names visible. This prevents false
 * "undeclared variable" errors when a name is declared in another module.
 */
export function analyzeProject(modules: ProjectAnalysisInput[]): Map<string, Diagnostic[]> {
  const parsed = modules.map((module) => ({ module, ast: parseModule(module.content) }))
  const projectNames = new Set<string>()
  for (const { module, ast } of parsed) {
    projectNames.add(lower(module.name))
    for (const symbol of ast.symbols) {
      if (symbol.scope === 'module') projectNames.add(lower(symbol.name))
    }
    for (const procedure of ast.procedures) projectNames.add(lower(procedure.name))
  }
  const result = new Map<string, Diagnostic[]>()
  for (const { module, ast } of parsed) {
    result.set(module.id, analyzeModule(module.content, ast, { projectNames }))
  }
  return result
}

function isGlobalName(name: string): boolean {
  return GLOBAL_IDENTIFIERS.has(name)
}

function isBuiltinName(name: string): boolean {
  return (
    VBA_FUNCTIONS.some((item) => lower(item.name) === name) ||
    VBA_CONSTANTS.some((constant) => lower(constant) === name)
  )
}

function isDeclaredLocal(ast: ModuleAst, reference: ReferenceInfo): boolean {
  const procedureName = reference.procedureName
  if (!procedureName) return false
  const candidates = ast.symbols.filter(
    (symbol) =>
      symbol.scope === 'procedure' &&
      symbol.containerName === procedureName &&
      lower(symbol.name) === lower(reference.name)
  )
  if (candidates.length > 0) return true
  const procedure = ast.procedures.find((item) => item.name === procedureName)
  if (procedure?.params?.some((param) => lower(param.name) === lower(reference.name))) return true
  // Loop variables and `With` blocks declare implicitly in VBA only without Option Explicit.
  return false
}

function blockLabel(kind: string): string {
  switch (kind) {
    case 'if':
      return 'If'
    case 'for':
      return 'For'
    case 'do':
      return 'Do'
    case 'with':
      return 'With'
    case 'select':
      return 'Select Case'
    case 'while':
      return 'While'
    case 'type':
      return 'Type'
    case 'enum':
      return 'Enum'
    case 'sub':
      return 'Sub'
    case 'function':
      return 'Function'
    default:
      return 'Property'
  }
}

export interface FoldingRange {
  startLine: number
  endLine: number
  kind: 'region'
}

export function foldingRanges(ast: ModuleAst): FoldingRange[] {
  const ranges: FoldingRange[] = []
  for (const block of ast.blocks) {
    if (!block.closed) continue
    if (block.endLine - block.startLine < 1) continue
    ranges.push({ startLine: block.startLine, endLine: block.endLine, kind: 'region' })
  }
  return ranges.sort((a, b) => a.startLine - b.startLine)
}

export interface OutlineSymbol {
  name: string
  kind: string
  detail?: string
  range: SourceRange
  selectionRange: SourceRange
  children?: OutlineSymbol[]
}

export function outlineSymbols(ast: ModuleAst): OutlineSymbol[] {
  const items: OutlineSymbol[] = []
  for (const symbol of ast.symbols) {
    if (
      symbol.containerName === undefined &&
      ['procedure', 'function', 'property', 'type', 'enum'].includes(symbol.kind)
    ) {
      items.push({
        name: symbol.name,
        kind: symbol.kind,
        detail: symbol.returnType ? `As ${symbol.returnType}` : undefined,
        range: symbol.range,
        selectionRange: symbol.selectionRange,
        children: ast.symbols
          .filter((child) => child.containerName === symbol.name)
          .map((child) => ({
            name: child.name,
            kind: child.kind,
            detail: child.typeName,
            range: child.range,
            selectionRange: child.selectionRange
          }))
      })
    } else if (
      symbol.scope === 'module' &&
      !['variable', 'constant', 'declare', 'event'].includes(symbol.kind)
    ) {
      items.push({
        name: symbol.name,
        kind: symbol.kind,
        detail: symbol.typeName,
        range: symbol.range,
        selectionRange: symbol.selectionRange
      })
    }
  }
  return items
}

export interface CompletionEntry {
  label: string
  kind:
    | 'keyword'
    | 'function'
    | 'variable'
    | 'procedure'
    | 'property'
    | 'class'
    | 'module'
    | 'constant'
    | 'type'
    | 'enum'
    | 'field'
  detail?: string
  documentation?: string
}

function builtinObjectMembers(typeName: string): CompletionEntry[] | null {
  const key = Object.keys(VBA_BUILTIN_OBJECTS).find((name) => lower(name) === lower(typeName))
  if (!key) return null
  return VBA_BUILTIN_OBJECTS[key].map((member) => ({
    label: member.name,
    kind: member.kind === 'method' ? 'procedure' : 'property',
    detail: member.signature ?? member.kind,
    documentation: member.documentation
  }))
}

function resolveReceiverType(ast: ModuleAst, receiver: string, offset: number): string | undefined {
  const symbol = lookupSymbol(ast, receiver, offset)
  if (symbol?.typeName) return symbol.typeName.replace(/^new\s+/i, '').trim()
  // Receiver may itself be a known object (Application, Range, Me...).
  const known = Object.keys(VBA_BUILTIN_OBJECTS).find((name) => lower(name) === lower(receiver))
  return known ?? receiver
}

export function getCompletions(
  ast: ModuleAst,
  source: string,
  offset: number,
  projectSymbols?: { label: string; kind: CompletionEntry['kind']; detail?: string }[]
): CompletionEntry[] {
  const member = memberAccessContext(source, offset)
  if (member) {
    const typeName = resolveReceiverType(ast, member.receiver, offset)
    if (typeName) {
      const members = builtinObjectMembers(typeName)
      if (members) return members
    }
    return []
  }

  const entries: CompletionEntry[] = []
  const seen = new Set<string>()

  const add = (entry: CompletionEntry): void => {
    const key = lower(entry.label)
    if (seen.has(key)) return
    seen.add(key)
    entries.push(entry)
  }

  const procedure = procedureAt(ast, positionAt(source, offset))

  for (const symbol of ast.symbols) {
    if (
      symbol.scope === 'procedure' &&
      procedure &&
      lower(symbol.containerName ?? '') !== lower(procedure.name)
    )
      continue
    if (symbol.scope === 'procedure' && !procedure) continue
    add({
      label: symbol.name,
      kind:
        symbol.kind === 'procedure'
          ? 'procedure'
          : symbol.kind === 'function'
            ? 'function'
            : symbol.kind === 'constant'
              ? 'constant'
              : symbol.kind === 'type'
                ? 'type'
                : symbol.kind === 'enum'
                  ? 'enum'
                  : 'variable',
      detail: symbol.typeName ?? symbol.returnType,
      documentation: symbolDocumentation(symbol)
    })
  }
  if (procedure?.params) {
    for (const param of procedure.params) {
      add({ label: param.name, kind: 'variable', detail: param.typeName })
    }
  }
  for (const item of VBA_FUNCTIONS) {
    add({
      label: item.name,
      kind: 'function',
      detail: item.signature,
      documentation: item.documentation
    })
  }
  for (const constant of VBA_CONSTANTS) {
    add({ label: constant, kind: 'constant' })
  }
  for (const keyword of Array.from(VBA_KEYWORDS)) {
    add({
      label: keyword,
      kind: 'keyword',
      documentation: VBA_KEYWORD_DOCS[keyword]
    })
  }
  for (const typeName of Array.from(VBA_TYPE_NAMES)) {
    add({ label: typeName, kind: 'type' })
  }
  if (projectSymbols) {
    for (const symbol of projectSymbols) add({ ...symbol })
  }

  return entries
}

export function procedureAtPosition(
  ast: ModuleAst,
  position: SourcePosition
): ProcedureInfo | null {
  return procedureAt(ast, position)
}

function procedureAt(ast: ModuleAst, position: SourcePosition): ProcedureInfo | null {
  for (const procedure of ast.procedures) {
    const start = procedure.line
    const end = procedure.bodyRange.end.line
    if (position.line >= start && position.line <= end) return procedure
  }
  return null
}

export function lookupSymbol(
  ast: ModuleAst,
  name: string,
  offset: number,
  source?: string
): SymbolInfo | null {
  const position = source ? positionAt(source, offset) : { line: 1, column: 1 }
  const procedure = procedureAt(ast, position)
  if (procedure) {
    const local = ast.symbols.find(
      (symbol) =>
        symbol.scope === 'procedure' &&
        lower(symbol.containerName ?? '') === lower(procedure.name) &&
        lower(symbol.name) === lower(name)
    )
    if (local) return local
    const param = procedure.params?.find((item) => lower(item.name) === lower(name))
    if (param) {
      return {
        ...procedure,
        name: param.name,
        kind: 'parameter',
        typeName: param.typeName,
        selectionRange: param.range,
        range: param.range
      }
    }
  }
  const moduleSymbol = ast.symbols.find(
    (symbol) => symbol.scope === 'module' && lower(symbol.name) === lower(name)
  )
  return moduleSymbol ?? null
}

export function symbolDocumentation(symbol: SymbolInfo): string {
  const visibility = symbol.isPublic ? 'Public' : 'Private'
  if (symbol.kind === 'procedure') {
    const params =
      symbol.params
        ?.map(
          (param) =>
            `${param.isByRef ? 'ByRef ' : 'ByVal '}${param.name}${param.typeName ? ` As ${param.typeName}` : ''}`
        )
        .join(', ') ?? ''
    return `${visibility} Sub ${symbol.name}(${params})`
  }
  if (symbol.kind === 'function') {
    const params =
      symbol.params
        ?.map(
          (param) =>
            `${param.isByRef ? 'ByRef ' : 'ByVal '}${param.name}${param.typeName ? ` As ${param.typeName}` : ''}`
        )
        .join(', ') ?? ''
    return `${visibility} Function ${symbol.name}(${params})${symbol.returnType ? ` As ${symbol.returnType}` : ''}`
  }
  if (symbol.kind === 'property') return `${visibility} Property ${symbol.name}`
  if (symbol.kind === 'constant')
    return `${visibility} Const ${symbol.name}${symbol.typeName ? ` As ${symbol.typeName}` : ''}`
  return `${visibility} ${symbol.name}${symbol.typeName ? ` As ${symbol.typeName}` : ''}`
}

export function hoverFor(
  ast: ModuleAst,
  source: string,
  offset: number
): { contents: string; range: SourceRange } | null {
  const word = wordAt(source, offset)
  if (!word) return null
  const symbol = lookupSymbol(ast, word.word, offset, source)
  const startPos = positionAt(source, word.start)
  const endPos = positionAt(source, word.end)
  const exactRange: SourceRange = { start: startPos, end: endPos }

  if (symbol) {
    return { contents: `**${symbolDocumentation(symbol)}**`, range: symbol.selectionRange }
  }
  const builtin = VBA_FUNCTIONS.find((item) => lower(item.name) === lower(word.word))
  if (builtin) {
    return {
      contents: `**${builtin.signature}**\n\n${builtin.documentation ?? ''}`.trim(),
      range: exactRange
    }
  }
  const keywordDoc = VBA_KEYWORD_DOCS[lower(word.word)]
  if (keywordDoc) {
    return { contents: `**${word.word}**\n\n${keywordDoc}`, range: exactRange }
  }
  return null
}

export interface SignatureContext {
  name: string
  activeParameter: number
}

/** Finds the call whose argument list contains `offset`. */
export function signatureContext(source: string, offset: number): SignatureContext | null {
  const before = tokenize(source.slice(0, offset))
  let depth = 0
  let openIndex = -1
  for (let index = before.length - 1; index >= 0; index--) {
    const token = before[index]
    if (token.text === ')') depth++
    if (token.text === '(') {
      if (depth === 0) {
        openIndex = index
        break
      }
      depth--
    }
  }
  if (openIndex < 0) return null
  const nameToken = before[openIndex - 1]
  if (!nameToken || !(nameToken.kind === 'identifier' || nameToken.kind === 'keyword')) return null
  let active = 0
  let nesting = 0
  for (let index = openIndex + 1; index < before.length; index++) {
    const token = before[index]
    if (token.text === '(') nesting++
    if (token.text === ')') nesting--
    if (token.text === ',' && nesting === 0) active++
  }
  return { name: nameToken.text, activeParameter: active }
}

export function referencesInModule(ast: ModuleAst, name: string): SourceRange[] {
  return ast.references
    .filter((reference) => lower(reference.name) === lower(name))
    .map((reference) => reference.range)
}

export function diagnoseParseErrors(source: string): Diagnostic[] {
  const ast = parseModule(source)
  const diagnostics: Diagnostic[] = []
  for (const statement of ast.lines.flatMap((line) => splitStatements(line.tokens))) {
    if (statement.length === 0) continue
    const first = statement[0]
    if (first.kind === 'unknown') {
      diagnostics.push({
        severity: 'error',
        code: 'VB011',
        message: `Caractere inesperado: ${first.text}`,
        range: rangeForToken(first),
        source: ANALYSIS_SOURCE
      })
    }
  }
  return diagnostics
}

export function severityWeight(severity: DiagnosticSeverity): number {
  return severity === 'error' ? 100 : severity === 'warning' ? 50 : severity === 'info' ? 10 : 1
}

export const UNUSED_CATEGORY = 'unused'

export { offsetAt }
