/**
 * Lightweight VBA structural parser.
 *
 * This is deliberately not a full compiler: it extracts procedures, declarations,
 * blocks and references with enough fidelity to power navigation, diagnostics,
 * folding and the formatter, while staying resilient to incomplete code.
 */

import type { SourcePosition, SourceRange, Token, LogicalLine } from './lexer'
import { tokenize, splitLogicalLines, VBA_TYPES } from './lexer'

export type SymbolKind =
  | 'procedure'
  | 'function'
  | 'property'
  | 'variable'
  | 'constant'
  | 'parameter'
  | 'type'
  | 'enum'
  | 'enumMember'
  | 'event'
  | 'declare'

export interface ParameterInfo {
  name: string
  typeName?: string
  isOptional: boolean
  isByRef: boolean
  isParamArray: boolean
  defaultValue?: string
  range: SourceRange
}

export interface SymbolInfo {
  name: string
  kind: SymbolKind
  typeName?: string
  /** Module level or local to a procedure. */
  scope: 'module' | 'procedure'
  containerName?: string
  range: SourceRange
  selectionRange: SourceRange
  isPublic: boolean
  isStatic: boolean
  params?: ParameterInfo[]
  returnType?: string
  documentation?: string
  /** 1-based declaration line. */
  line: number
}

export interface ProcedureInfo extends SymbolInfo {
  kind: 'procedure' | 'function' | 'property'
  bodyRange: SourceRange
  paramListRange: SourceRange
  /** True when VBE treats it as a Property Get/Let/Set. */
  propertyMode?: 'get' | 'let' | 'set'
}

export type BlockKind =
  | 'if'
  | 'for'
  | 'do'
  | 'with'
  | 'select'
  | 'while'
  | 'type'
  | 'enum'
  | 'sub'
  | 'function'
  | 'property'

export interface BlockInfo {
  kind: BlockKind
  startLine: number
  endLine: number
  startRange: SourceRange
  endRange?: SourceRange
  closed: boolean
}

export interface ReferenceInfo {
  name: string
  range: SourceRange
  isAssignment: boolean
  /** Name of the enclosing procedure, if any. */
  procedureName?: string
}

export interface ModuleAst {
  tokens: Token[]
  lines: LogicalLine[]
  symbols: SymbolInfo[]
  procedures: ProcedureInfo[]
  blocks: BlockInfo[]
  references: ReferenceInfo[]
  optionExplicit: boolean
  optionBase: number
  /** Line numbers of `Attribute` statements (ignored by analysis). */
  attributeLines: number[]
}

interface MutableBlock extends BlockInfo {
  closeKind?: string
}

const OPEN_PREFIX = new Set(['public', 'private', 'friend', 'global'])
const DECL_KEYWORDS = new Set([
  'dim',
  'private',
  'public',
  'global',
  'static',
  'const',
  'withevents'
])

function range(start: SourcePosition, end: SourcePosition): SourceRange {
  return { start, end }
}

function tokenRange(tokens: Token[]): SourceRange {
  const first = tokens[0]
  const last = tokens[tokens.length - 1]
  return range(first.range.start, last.range.end)
}

function text(tokens: Token[]): string {
  return tokens.map((token) => token.text).join(' ')
}

function isWord(token: Token | undefined, word: string): boolean {
  return !!token && token.text.toLowerCase() === word
}

export function splitStatements(tokens: Token[]): Token[][] {
  const statements: Token[][] = []
  let current: Token[] = []
  let depth = 0
  for (const token of tokens) {
    if (token.text === '(' || token.text === '[') depth++
    if (token.text === ')' || token.text === ']') depth = Math.max(0, depth - 1)
    if (token.text === ':' && depth === 0 && token.kind === 'operator') {
      if (current.length > 0) statements.push(current)
      current = []
      continue
    }
    current.push(token)
  }
  if (current.length > 0) statements.push(current)
  return statements
}

function stripAccessPrefix(tokens: Token[]): {
  tokens: Token[]
  isPublic: boolean
  isStatic: boolean
} {
  let index = 0
  let isPublic = true
  let isStatic = false
  while (index < tokens.length) {
    const word = tokens[index].text.toLowerCase()
    if (OPEN_PREFIX.has(word)) {
      isPublic = word === 'public' || word === 'global' || word === 'friend'
      index++
      continue
    }
    if (word === 'static') {
      isStatic = true
      index++
      continue
    }
    if (word === 'withevents') {
      index++
      continue
    }
    break
  }
  return { tokens: tokens.slice(index), isPublic, isStatic }
}

function parseTypeName(tokens: Token[]): string | undefined {
  const words: string[] = []
  let index = 0
  if (isWord(tokens[0], 'new')) index++
  while (index < tokens.length) {
    const token = tokens[index]
    if (token.text === '(' || token.text === ')' || token.text === ',') break
    if (token.text === '=') break
    words.push(token.text)
    index++
  }
  if (words.length === 0) return undefined
  return words.join(' ')
}

function parseParamList(tokens: Token[]): { params: ParameterInfo[]; range?: SourceRange } {
  const open = tokens.findIndex((token) => token.text === '(')
  if (open < 0) return { params: [] }
  let depth = 0
  let close = -1
  for (let index = open; index < tokens.length; index++) {
    if (tokens[index].text === '(') depth++
    if (tokens[index].text === ')') {
      depth--
      if (depth === 0) {
        close = index
        break
      }
    }
  }
  if (close < 0) return { params: [] }
  const inner = tokens.slice(open + 1, close)
  const groups: Token[][] = []
  let current: Token[] = []
  depth = 0
  for (const token of inner) {
    if (token.text === '(') depth++
    if (token.text === ')') depth--
    if (token.text === ',' && depth === 0) {
      if (current.length > 0) groups.push(current)
      current = []
      continue
    }
    current.push(token)
  }
  if (current.length > 0) groups.push(current)

  const params: ParameterInfo[] = []
  for (const group of groups) {
    let index = 0
    let isOptional = false
    let isByRef = true
    let isParamArray = false
    while (index < group.length && group[index].kind === 'keyword') {
      const word = group[index].text.toLowerCase()
      if (word === 'optional') {
        isOptional = true
        index++
        continue
      }
      if (word === 'byval') {
        isByRef = false
        index++
        continue
      }
      if (word === 'byref') {
        isByRef = true
        index++
        continue
      }
      if (word === 'paramarray') {
        isParamArray = true
        index++
        continue
      }
      break
    }
    const nameToken = group[index]
    if (!nameToken || nameToken.kind !== 'identifier') continue
    let cursor = index + 1
    if (group[cursor]?.text === '(') {
      while (cursor < group.length && group[cursor].text !== ')') cursor++
      cursor++
    }
    let typeName: string | undefined
    let defaultValue: string | undefined
    if (isWord(group[cursor], 'as')) {
      cursor++
      const typeTokens: Token[] = []
      while (cursor < group.length && group[cursor].text !== '=') {
        typeTokens.push(group[cursor])
        cursor++
      }
      typeName = parseTypeName(typeTokens)
    }
    if (group[cursor]?.text === '=') {
      defaultValue = text(group.slice(cursor + 1))
    }
    params.push({
      name: nameToken.text,
      typeName,
      isOptional,
      isByRef,
      isParamArray,
      defaultValue,
      range: tokenRange(group)
    })
  }
  return { params, range: range(tokens[open].range.start, tokens[close].range.end) }
}

interface DeclaredItem {
  name: string
  typeName?: string
  isArray: boolean
}

function parseDeclarators(tokens: Token[]): DeclaredItem[] {
  const items: DeclaredItem[] = []
  let current: Token[] = []
  let depth = 0
  for (const token of tokens) {
    if (token.text === '(') depth++
    if (token.text === ')') depth--
    if (token.text === ',' && depth === 0) {
      if (current.length > 0) items.push(parseDeclarator(current))
      current = []
      continue
    }
    current.push(token)
  }
  if (current.length > 0) items.push(parseDeclarator(current))
  return items
}

function parseDeclarator(tokens: Token[]): DeclaredItem {
  const first = tokens.find((token) => token.kind === 'identifier')
  const name = first?.text ?? ''
  const isArray = tokens.some((token) => token.text === '(')
  let typeName: string | undefined
  const asIndex = tokens.findIndex((token) => isWord(token, 'as'))
  if (asIndex >= 0) {
    const typeTokens: Token[] = []
    for (let index = asIndex + 1; index < tokens.length; index++) {
      if (tokens[index].text === '=') break
      typeTokens.push(tokens[index])
    }
    typeName = parseTypeName(typeTokens)
  }
  return { name, typeName, isArray }
}

function pushBlock(blocks: MutableBlock[], kind: BlockKind, token: Token): void {
  blocks.push({
    kind,
    startLine: token.range.start.line,
    endLine: token.range.start.line,
    startRange: token.range,
    closed: false
  })
}

function closeBlock(blocks: MutableBlock[], kind: BlockKind, token: Token): void {
  for (let index = blocks.length - 1; index >= 0; index--) {
    const block = blocks[index]
    if (block.kind === kind && !block.closed) {
      block.closed = true
      block.endLine = token.range.start.line
      block.endRange = token.range
      return
    }
  }
}

export function parseModule(source: string): ModuleAst {
  const tokens = tokenize(source)
  const lines = splitLogicalLines(tokens)
  const symbols: SymbolInfo[] = []
  const procedures: ProcedureInfo[] = []
  const blocks: MutableBlock[] = []
  const references: ReferenceInfo[] = []
  const attributeLines: number[] = []
  let optionExplicit = false
  let optionBase = 0

  let currentProcedure: ProcedureInfo | null = null
  let typeBlock: { kind: 'type' | 'enum'; name: string } | null = null
  let localDeclared = new Set<string>()

  const addSymbol = (symbol: SymbolInfo): void => {
    symbols.push(symbol)
  }

  for (const line of lines) {
    for (const statement of splitStatements(line.tokens)) {
      if (statement.length === 0) continue
      const first = statement[0]
      const firstWord = first.text.toLowerCase()

      if (firstWord === 'attribute' || firstWord === 'defint' || firstWord === 'defstr') {
        if (firstWord === 'attribute') attributeLines.push(first.range.start.line)
        continue
      }

      if (firstWord === 'option') {
        const optionWord = statement[1]?.text.toLowerCase()
        if (optionWord === 'explicit') optionExplicit = true
        if (optionWord === 'base' && statement[2]) optionBase = Number(statement[2].text) || 0
        continue
      }

      // Type / Enum blocks (including Private/Public visibility).
      const typeAccess = stripAccessPrefix(statement)
      const typeHead = typeAccess.tokens
      const typeHeadWord = typeHead[0]?.text.toLowerCase()
      if (typeHeadWord === 'type' && typeHead[1]?.kind === 'identifier') {
        const nameToken = typeHead[1]
        addSymbol({
          name: nameToken.text,
          kind: 'type',
          scope: 'module',
          range: tokenRange(statement),
          selectionRange: nameToken.range,
          isPublic: typeAccess.isPublic,
          isStatic: false,
          line: nameToken.range.start.line
        })
        pushBlock(blocks, 'type', typeHead[0])
        typeBlock = { kind: 'type', name: nameToken.text }
        continue
      }
      if (typeHeadWord === 'enum' && typeHead[1]?.kind === 'identifier') {
        const nameToken = typeHead[1]
        addSymbol({
          name: nameToken.text,
          kind: 'enum',
          scope: 'module',
          range: tokenRange(statement),
          selectionRange: nameToken.range,
          isPublic: typeAccess.isPublic,
          isStatic: false,
          line: nameToken.range.start.line
        })
        pushBlock(blocks, 'enum', typeHead[0])
        typeBlock = { kind: 'enum', name: nameToken.text }
        continue
      }
      if (firstWord === 'end' && (isWord(statement[1], 'type') || isWord(statement[1], 'enum'))) {
        closeBlock(blocks, isWord(statement[1], 'type') ? 'type' : 'enum', first)
        typeBlock = null
        continue
      }
      if (typeBlock) {
        const nameToken = statement.find((token) => token.kind === 'identifier')
        if (
          nameToken &&
          (typeBlock.kind === 'type' || statement.some((token) => isWord(token, 'as')))
        ) {
          const asIndex = statement.findIndex((token) => isWord(token, 'as'))
          addSymbol({
            name: nameToken.text,
            kind: typeBlock.kind === 'enum' ? 'enumMember' : 'variable',
            typeName: asIndex >= 0 ? parseTypeName(statement.slice(asIndex + 1)) : undefined,
            scope: 'module',
            containerName: typeBlock.name,
            range: tokenRange(statement),
            selectionRange: nameToken.range,
            isPublic: true,
            isStatic: false,
            line: nameToken.range.start.line
          })
        }
        continue
      }

      // Procedures (Sub/Function/Property Get-Let-Set).
      const stripped = stripAccessPrefix(statement)
      const head = stripped.tokens
      const headWord = head[0]?.text.toLowerCase()
      const propertyMode =
        headWord === 'property' && ['get', 'let', 'set'].includes(head[1]?.text.toLowerCase() ?? '')
          ? (head[1].text.toLowerCase() as 'get' | 'let' | 'set')
          : undefined
      const isProcedureDecl =
        headWord === 'sub' || headWord === 'function' || propertyMode !== undefined
      const nameIndex = propertyMode ? 2 : 1

      if (isProcedureDecl && head[nameIndex]?.kind === 'identifier') {
        const kindWord = headWord
        const nameToken = head[nameIndex]
        const paramParsed = parseParamList(head)
        const afterParams = head.findIndex((token) => token.text === ')')
        let returnType: string | undefined
        if (kindWord === 'function' || kindWord === 'property') {
          const asIndex = head.findIndex(
            (token, index) => index > Math.max(afterParams, 1) && isWord(token, 'as')
          )
          if (asIndex >= 0) returnType = parseTypeName(head.slice(asIndex + 1))
        }
        const symbol: ProcedureInfo = {
          name: nameToken.text,
          kind:
            kindWord === 'sub' ? 'procedure' : kindWord === 'function' ? 'function' : 'property',
          typeName: returnType,
          returnType,
          scope: 'module',
          range: tokenRange(statement),
          selectionRange: nameToken.range,
          isPublic: stripped.isPublic,
          isStatic: stripped.isStatic,
          params: paramParsed.params,
          propertyMode,
          bodyRange: range(nameToken.range.start, nameToken.range.end),
          paramListRange: paramParsed.range ?? range(nameToken.range.end, nameToken.range.end),
          line: nameToken.range.start.line
        }
        addSymbol(symbol)
        procedures.push(symbol)
        currentProcedure = symbol
        localDeclared = new Set(symbol.params?.map((param) => param.name.toLowerCase()) ?? [])
        pushBlock(
          blocks,
          kindWord === 'sub' ? 'sub' : kindWord === 'function' ? 'function' : 'property',
          head[0]
        )
        continue
      }

      if (
        firstWord === 'end' &&
        ['sub', 'function', 'property'].includes(statement[1]?.text.toLowerCase() ?? '')
      ) {
        const endWord = statement[1].text.toLowerCase()
        closeBlock(
          blocks,
          endWord === 'sub' ? 'sub' : endWord === 'function' ? 'function' : 'property',
          first
        )
        if (currentProcedure) {
          currentProcedure.bodyRange.end = statement[statement.length - 1].range.end
          currentProcedure = null
        }
        localDeclared = new Set()
        continue
      }

      // Declarations.
      if (
        firstWord === 'declare' ||
        (OPEN_PREFIX.has(firstWord) && isWord(statement[1], 'declare'))
      ) {
        const declareIndex = statement.findIndex((token) =>
          ['declare'].includes(token.text.toLowerCase())
        )
        const callableIndex = statement.findIndex(
          (token, index) =>
            index > declareIndex && ['sub', 'function'].includes(token.text.toLowerCase())
        )
        const nameToken =
          callableIndex >= 0
            ? statement.slice(callableIndex + 1).find((token) => token.kind === 'identifier')
            : statement
                .slice(declareIndex + 1)
                .find(
                  (token) => token.kind === 'identifier' && token.text.toLowerCase() !== 'ptrsafe'
                )
        if (nameToken) {
          addSymbol({
            name: nameToken.text,
            kind: 'declare',
            scope: 'module',
            range: tokenRange(statement),
            selectionRange: nameToken.range,
            isPublic: firstWord === 'public',
            isStatic: false,
            line: nameToken.range.start.line
          })
        }
        continue
      }

      if (firstWord === 'event' && statement[1]?.kind === 'identifier') {
        addSymbol({
          name: statement[1].text,
          kind: 'event',
          scope: 'module',
          range: tokenRange(statement),
          selectionRange: statement[1].range,
          isPublic: true,
          isStatic: false,
          params: parseParamList(statement).params,
          line: statement[1].range.start.line
        })
        continue
      }

      let declIndex = -1
      if (DECL_KEYWORDS.has(firstWord)) {
        declIndex = 0
      } else if (
        OPEN_PREFIX.has(firstWord) &&
        DECL_KEYWORDS.has(statement[1]?.text.toLowerCase() ?? '')
      ) {
        declIndex = 1
      }
      const declWord = declIndex >= 0 ? statement[declIndex].text.toLowerCase() : ''
      if (declIndex >= 0 && declWord) {
        const isConst = declWord === 'const'
        const isModuleScope = !currentProcedure
        const declarators = parseDeclarators(statement.slice(declIndex + 1))
        for (const item of declarators) {
          if (!item.name) continue
          const nameToken = statement.find(
            (token) => token.kind === 'identifier' && token.text === item.name
          )
          if (!nameToken) continue
          const accessPrefix = statement.slice(0, declIndex + 1)
          const isPublicDeclaration = accessPrefix.some((token) => {
            const word = token.text.toLowerCase()
            return word === 'public' || word === 'global'
          })
          addSymbol({
            name: item.name,
            kind: isConst ? 'constant' : 'variable',
            typeName: item.typeName,
            scope: isModuleScope ? 'module' : 'procedure',
            containerName: currentProcedure?.name,
            range: tokenRange(statement),
            selectionRange: nameToken.range,
            isPublic: isModuleScope ? isPublicDeclaration : false,
            isStatic: declWord === 'static',
            line: nameToken.range.start.line
          })
          if (!isModuleScope) localDeclared.add(item.name.toLowerCase())
        }
        continue
      }

      // Blocks (multi-line only).
      if (firstWord === 'if') {
        const thenIndex = statement.findIndex((token) => isWord(token, 'then'))
        if (thenIndex === statement.length - 1) pushBlock(blocks, 'if', first)
        collectReferences(statement, currentProcedure?.name, references)
        continue
      }
      if (firstWord === 'elseif' || firstWord === 'else') {
        collectReferences(statement, currentProcedure?.name, references)
        continue
      }
      if (firstWord === 'end' && isWord(statement[1], 'if')) {
        closeBlock(blocks, 'if', first)
        continue
      }
      if (firstWord === 'for') {
        pushBlock(blocks, 'for', first)
        collectReferences(statement, currentProcedure?.name, references)
        continue
      }
      if (firstWord === 'next') {
        closeBlock(blocks, 'for', first)
        collectReferences(statement, currentProcedure?.name, references)
        continue
      }
      if (firstWord === 'do') {
        pushBlock(blocks, 'do', first)
        collectReferences(statement, currentProcedure?.name, references)
        continue
      }
      if (firstWord === 'loop') {
        closeBlock(blocks, 'do', first)
        collectReferences(statement, currentProcedure?.name, references)
        continue
      }
      if (firstWord === 'while') {
        pushBlock(blocks, 'while', first)
        collectReferences(statement, currentProcedure?.name, references)
        continue
      }
      if (firstWord === 'wend') {
        closeBlock(blocks, 'while', first)
        collectReferences(statement, currentProcedure?.name, references)
        continue
      }
      if (firstWord === 'with') {
        pushBlock(blocks, 'with', first)
        collectReferences(statement, currentProcedure?.name, references)
        continue
      }
      if (firstWord === 'end' && isWord(statement[1], 'with')) {
        closeBlock(blocks, 'with', first)
        collectReferences(statement, currentProcedure?.name, references)
        continue
      }
      if (firstWord === 'select') {
        pushBlock(blocks, 'select', first)
        collectReferences(statement, currentProcedure?.name, references)
        continue
      }
      if (firstWord === 'case') {
        collectReferences(statement, currentProcedure?.name, references)
        continue
      }
      if (firstWord === 'end' && isWord(statement[1], 'select')) {
        closeBlock(blocks, 'select', first)
        collectReferences(statement, currentProcedure?.name, references)
        continue
      }

      collectReferences(statement, currentProcedure?.name, references)
    }
  }

  // Any still-open procedure body ends at the last line.
  for (const procedure of procedures) {
    if (procedure.bodyRange.end.line <= procedure.line) {
      const last = tokens[tokens.length - 1]
      procedure.bodyRange.end = last ? last.range.end : procedure.bodyRange.end
    }
  }

  return {
    tokens,
    lines,
    symbols,
    procedures,
    blocks,
    references,
    optionExplicit,
    optionBase,
    attributeLines
  }
}

function collectReferences(
  statement: Token[],
  procedureName: string | undefined,
  out: ReferenceInfo[]
): void {
  const firstWord = statement[0].text.toLowerCase()
  if (firstWord === 'goto' || firstWord === 'gosub') return
  const isDeclarationLine =
    DECL_KEYWORDS.has(firstWord) ||
    (OPEN_PREFIX.has(firstWord) && DECL_KEYWORDS.has(statement[1]?.text.toLowerCase() ?? ''))
  if (isDeclarationLine) return

  const assignmentIndex = statement.findIndex((token) => token.text === '=')
  const targetName =
    assignmentIndex > 0 && statement[assignmentIndex - 1]?.kind === 'identifier'
      ? statement[assignmentIndex - 1].text
      : undefined

  for (let index = 0; index < statement.length; index++) {
    const token = statement[index]
    if (token.kind !== 'identifier') continue
    const previous = statement[index - 1]
    const next = statement[index + 1]
    if (previous?.text === '.') continue
    if (next?.text === ':=' && next.kind === 'operator') continue
    if (
      previous &&
      ['as', 'new', 'lib', 'implements', 'alias'].includes(previous.text.toLowerCase())
    )
      continue
    if (previous?.text === '&' && index > 0) continue
    const isAssignment =
      targetName !== undefined && token.text === targetName && index === assignmentIndex - 1
    out.push({ name: token.text, range: token.range, isAssignment, procedureName })
  }
}

/** Returns every identifier occurrence of `name` (case-insensitive). */
export function findReferences(ast: ModuleAst, name: string): ReferenceInfo[] {
  const lowerName = name.toLowerCase()
  return ast.references.filter((reference) => reference.name.toLowerCase() === lowerName)
}

export function positionAt(source: string, offset: number): SourcePosition {
  let line = 1
  let column = 1
  for (let index = 0; index < offset && index < source.length; index++) {
    if (source[index] === '\n') {
      line++
      column = 1
    } else {
      column++
    }
  }
  return { line, column }
}

export function offsetAt(source: string, position: SourcePosition): number {
  let line = 1
  let index = 0
  while (line < position.line && index < source.length) {
    if (source[index] === '\n') line++
    index++
  }
  return Math.min(source.length, index + position.column - 1)
}

export function wordAt(
  source: string,
  offset: number
): { word: string; start: number; end: number } | null {
  if (offset < 0 || offset > source.length) return null
  let start = offset
  let end = offset
  while (start > 0 && /[A-Za-z0-9_]/.test(source[start - 1])) start--
  while (end < source.length && /[A-Za-z0-9_]/.test(source[end])) end++
  if (start === end) return null
  return { word: source.slice(start, end), start, end }
}

/** True when the cursor sits after a `.` (member access). */
export function memberAccessContext(source: string, offset: number): { receiver: string } | null {
  let index = offset
  while (index > 0 && /[A-Za-z0-9_]/.test(source[index - 1])) index--
  if (index === 0 || source[index - 1] !== '.') return null
  const receiverEnd = index - 1
  let receiverStart = receiverEnd
  while (receiverStart > 0 && /[A-Za-z0-9_$]/.test(source[receiverStart - 1])) receiverStart--
  if (receiverStart === receiverEnd) return null
  const receiver = source.slice(receiverStart, receiverEnd)
  if (!receiver) return null
  return { receiver }
}

export const TYPE_KEYWORDS = VBA_TYPES
