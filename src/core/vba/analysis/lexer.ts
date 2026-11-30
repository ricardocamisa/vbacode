/**
 * VBA lexer.
 *
 * Produces a flat token stream with exact positions. It is intentionally
 * tolerant: unknown characters become `unknown` tokens and the analyser keeps
 * going, because an editor must survive half-typed lines.
 */

export type TokenKind =
  | 'identifier'
  | 'keyword'
  | 'number'
  | 'string'
  | 'date'
  | 'comment'
  | 'operator'
  | 'punctuation'
  | 'newline'
  | 'label'
  | 'unknown'

export interface SourcePosition {
  /** 1-based line. */
  line: number
  /** 1-based column. */
  column: number
}

export interface SourceRange {
  start: SourcePosition
  end: SourcePosition
}

export interface Token {
  kind: TokenKind
  text: string
  range: SourceRange
  /** Byte offsets in the source string (UTF-16 code units). */
  start: number
  end: number
}

export const VBA_KEYWORDS = new Set<string>([
  'access',
  'addressof',
  'and',
  'any',
  'as',
  'attribute',
  'byref',
  'byval',
  'call',
  'case',
  'class',
  'close',
  'const',
  'date',
  'declare',
  'defbool',
  'defbyte',
  'defcur',
  'defdate',
  'defdbl',
  'defdec',
  'defint',
  'deflng',
  'deflnglng',
  'deflngptr',
  'defobj',
  'defsng',
  'defstr',
  'defvar',
  'dim',
  'do',
  'double',
  'each',
  'else',
  'elseif',
  'empty',
  'end',
  'enum',
  'eqv',
  'erase',
  'error',
  'event',
  'exit',
  'false',
  'for',
  'friend',
  'function',
  'get',
  'global',
  'gosub',
  'goto',
  'if',
  'imp',
  'implements',
  'in',
  'input',
  'is',
  'let',
  'lib',
  'like',
  'line',
  'lock',
  'long',
  'loop',
  'lset',
  'me',
  'mod',
  'new',
  'next',
  'not',
  'nothing',
  'null',
  'on',
  'option',
  'optional',
  'or',
  'paramarray',
  'preserve',
  'private',
  'property',
  'public',
  'raiseevent',
  'redim',
  'rem',
  'resume',
  'return',
  'rset',
  'select',
  'set',
  'static',
  'step',
  'stop',
  'sub',
  'then',
  'to',
  'true',
  'type',
  'typeof',
  'unlock',
  'until',
  'variant',
  'wend',
  'while',
  'with',
  'withevents',
  'write',
  'xor'
])

export const VBA_TYPES = new Set<string>([
  'boolean',
  'byte',
  'currency',
  'date',
  'decimal',
  'double',
  'integer',
  'long',
  'longlong',
  'longptr',
  'object',
  'single',
  'string',
  'variant'
])

const OPERATORS = new Set([
  '&',
  '*',
  '+',
  '-',
  '/',
  '\\',
  '^',
  '=',
  '<',
  '>',
  ':',
  '!',
  '#',
  '@',
  '$',
  '%'
])
const TWO_CHAR_OPERATORS = new Set(['<>', '<=', '>=', ':=', '=<', '=>', '><', '+=', '-='])

export function isIdentifierStart(char: string): boolean {
  return /[A-Za-z_]/.test(char) || char.charCodeAt(0) > 0x7f
}

export function isIdentifierPart(char: string): boolean {
  return /[A-Za-z0-9_]/.test(char) || char.charCodeAt(0) > 0x7f
}

export function tokenize(source: string): Token[] {
  const tokens: Token[] = []
  let index = 0
  let line = 1
  let column = 1
  let atStatementStart = true

  const position = (): SourcePosition => ({ line, column })

  const push = (kind: TokenKind, text: string, start: number, startPos: SourcePosition): void => {
    tokens.push({
      kind,
      text,
      range: { start: startPos, end: position() },
      start,
      end: index
    })
  }

  const advance = (count = 1): void => {
    for (let step = 0; step < count; step++) {
      if (source[index] === '\n') {
        line++
        column = 1
      } else {
        column++
      }
      index++
    }
  }

  while (index < source.length) {
    const char = source[index]
    const start = index
    const startPos = position()

    if (char === ' ' || char === '\t' || char === '\f' || char === '\v') {
      advance()
      continue
    }

    if (char === '\r') {
      if (source[index + 1] === '\n') advance(2)
      else advance()
      push('newline', '\n', start, startPos)
      atStatementStart = true
      continue
    }

    if (char === '\n') {
      advance()
      push('newline', '\n', start, startPos)
      atStatementStart = true
      continue
    }

    // Line continuation: `_` followed by optional spaces and a newline.
    if (char === '_' && /^[ \t]*(\r?\n)/.test(source.slice(index + 1, index + 40))) {
      const match = /^[ \t]*(\r?\n)/.exec(source.slice(index + 1))!
      advance(1 + match[0].length)
      continue
    }

    if (char === "'") {
      while (index < source.length && source[index] !== '\n' && source[index] !== '\r') advance()
      push('comment', source.slice(start, index), start, startPos)
      continue
    }

    if (char === '"') {
      advance()
      let closed = false
      while (index < source.length) {
        if (source[index] === '"') {
          if (source[index + 1] === '"') {
            advance(2)
            continue
          }
          advance()
          closed = true
          break
        }
        if (source[index] === '\n' || source[index] === '\r') break
        advance()
      }
      push(closed ? 'string' : 'unknown', source.slice(start, index), start, startPos)
      atStatementStart = false
      continue
    }

    if (char === '#') {
      // Date literal: #1/1/2024# or #2024-01-01 12:00:00#
      const end = source.indexOf('#', index + 1)
      const candidate = end > index ? source.slice(index + 1, end) : ''
      if (end > index && candidate.length <= 40 && /\d/.test(candidate)) {
        advance(end - index + 1)
        push('date', source.slice(start, index), start, startPos)
        atStatementStart = false
        continue
      }
    }

    if (/[0-9]/.test(char) || (char === '.' && /[0-9]/.test(source[index + 1] ?? ''))) {
      let matched = ''
      if (char === '&' && /[hH]/.test(source[index + 1] ?? '')) {
        matched = /^&[hH][0-9A-Fa-f]+[&%]?/.exec(source.slice(index))?.[0] ?? ''
      } else {
        matched =
          /^(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?(&[hH][0-9A-Fa-f]+)?[%&!#@]?/.exec(
            source.slice(index)
          )?.[0] ?? ''
      }
      if (matched.length > 0) {
        advance(matched.length)
        push('number', matched, start, startPos)
        atStatementStart = false
        continue
      }
    }

    if (isIdentifierStart(char)) {
      let end = index + 1
      while (end < source.length && isIdentifierPart(source[end])) end++
      // Type sigils directly attached to identifiers are part of the name.
      if (/[%&!#@$]/.test(source[end] ?? '')) end++
      const word = source.slice(index, end)
      advance(end - index)
      const lower = word.toLowerCase()
      if (lower === 'rem' && atStatementStart && /[ \t]/.test(source[index] ?? '')) {
        while (index < source.length && source[index] !== '\n' && source[index] !== '\r') advance()
        push('comment', source.slice(start, index), start, startPos)
        continue
      }
      const kind: TokenKind =
        VBA_KEYWORDS.has(lower) || VBA_TYPES.has(lower) ? 'keyword' : 'identifier'
      push(kind, word, start, startPos)
      // A label definition: `Name:` at statement start.
      if (atStatementStart && source[index] === ':' && source[index + 1] !== '=') {
        advance()
        tokens[tokens.length - 1].kind = 'label'
        tokens[tokens.length - 1].text = `${word}:`
        tokens[tokens.length - 1].end = index
        atStatementStart = false
        continue
      }
      atStatementStart = false
      continue
    }

    const two = source.slice(index, index + 2)
    if (TWO_CHAR_OPERATORS.has(two)) {
      advance(2)
      push('operator', two, start, startPos)
      atStatementStart = false
      continue
    }

    if (OPERATORS.has(char)) {
      advance()
      push('operator', char, start, startPos)
      atStatementStart = false
      continue
    }

    if ('(),.;'.includes(char)) {
      advance()
      push('punctuation', char, start, startPos)
      atStatementStart = false
      continue
    }

    advance()
    push('unknown', char, start, startPos)
  }

  return tokens
}

export interface LogicalLine {
  tokens: Token[]
  /** Token index of the first token in the full stream. */
  firstTokenIndex: number
  line: number
}

/** Groups tokens into logical lines, honouring `_` continuations. */
export function splitLogicalLines(tokens: Token[]): LogicalLine[] {
  const lines: LogicalLine[] = []
  let current: Token[] = []
  let firstIndex = -1
  let lineNumber = 1

  const flush = (): void => {
    if (current.length > 0) {
      lines.push({ tokens: current, firstTokenIndex: firstIndex, line: lineNumber })
      current = []
      firstIndex = -1
    }
  }

  for (let index = 0; index < tokens.length; index++) {
    const token = tokens[index]
    if (token.kind === 'newline') {
      flush()
      continue
    }
    if (token.kind === 'comment') continue
    if (firstIndex < 0) {
      firstIndex = index
      lineNumber = token.range.start.line
    }
    current.push(token)
  }
  flush()
  return lines
}

export function lower(text: string): string {
  return text.toLowerCase()
}
