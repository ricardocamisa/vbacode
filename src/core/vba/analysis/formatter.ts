/**
 * Deterministic VBA formatter (no AI, no network).
 *
 * It only touches what is safe: indentation, keyword casing, trailing spaces
 * and runs of blank lines. Expressions, comments and string literals are
 * preserved character for character (apart from indentation).
 */

import { tokenize } from './lexer'

export interface FormatOptions {
  indentSize?: number
  uppercaseKeywords?: boolean
  maxBlankLines?: number
}

const KEYWORD_CASE: Record<string, string> = {
  if: 'If',
  then: 'Then',
  else: 'Else',
  elseif: 'ElseIf',
  end: 'End',
  for: 'For',
  each: 'Each',
  next: 'Next',
  to: 'To',
  step: 'Step',
  do: 'Do',
  loop: 'Loop',
  until: 'Until',
  while: 'While',
  wend: 'Wend',
  with: 'With',
  select: 'Select',
  case: 'Case',
  sub: 'Sub',
  function: 'Function',
  property: 'Property',
  get: 'Get',
  let: 'Let',
  set: 'Set',
  dim: 'Dim',
  const: 'Const',
  redim: 'ReDim',
  preserve: 'Preserve',
  static: 'Static',
  public: 'Public',
  private: 'Private',
  friend: 'Friend',
  global: 'Global',
  as: 'As',
  new: 'New',
  byval: 'ByVal',
  byref: 'ByRef',
  optional: 'Optional',
  paramarray: 'ParamArray',
  withevents: 'WithEvents',
  exit: 'Exit',
  on: 'On',
  error: 'Error',
  resume: 'Resume',
  goto: 'GoTo',
  gosub: 'GoSub',
  call: 'Call',
  type: 'Type',
  enum: 'Enum',
  implements: 'Implements',
  option: 'Option',
  explicit: 'Explicit',
  base: 'Base',
  declare: 'Declare',
  lib: 'Lib',
  alias: 'Alias',
  event: 'Event',
  raiseevent: 'RaiseEvent',
  and: 'And',
  or: 'Or',
  not: 'Not',
  xor: 'Xor',
  mod: 'Mod',
  eqv: 'Eqv',
  imp: 'Imp',
  is: 'Is',
  like: 'Like',
  nothing: 'Nothing',
  null: 'Null',
  empty: 'Empty',
  true: 'True',
  false: 'False',
  me: 'Me',
  attribute: 'Attribute',
  rem: 'Rem',
  stop: 'Stop',
  load: 'Load',
  unload: 'Unload',
  erase: 'Erase',
  open: 'Open',
  close: 'Close',
  input: 'Input',
  write: 'Write',
  print: 'Print',
  put: 'Put',
  lock: 'Lock',
  unlock: 'Unlock',
  seek: 'Seek',
  line: 'Line',
  return: 'Return'
}

const CLOSERS = new Set(['next', 'loop', 'wend', 'else', 'elseif', 'case'])
const OPENERS = new Set(['for', 'do', 'while', 'with', 'select', 'type', 'enum'])
const PROCEDURE_OPENERS = new Set(['sub', 'function', 'property'])

export function formatModule(source: string, options: FormatOptions = {}): string {
  const indentSize = options.indentSize ?? 4
  const uppercase = options.uppercaseKeywords ?? true
  const maxBlank = options.maxBlankLines ?? 1

  const rawLines = source.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n')
  const output: string[] = []
  let depth = 0
  let blankRun = 0
  let previousContinued = false

  for (let rawIndex = 0; rawIndex < rawLines.length; rawIndex++) {
    const rawLine = rawLines[rawIndex]
    const trimmed = rawLine.trim()

    if (trimmed.length === 0) {
      blankRun++
      if (blankRun <= maxBlank && output.length > 0) output.push('')
      continue
    }
    blankRun = 0

    const line = uppercase ? uppercaseKeywords(rawLine) : rawLine
    const significant = significantTokens(line)

    if (significant.length === 0) {
      output.push(line.trimEnd())
      continue
    }

    let head = 0
    while (
      head < significant.length &&
      ['public', 'private', 'friend', 'global'].includes(significant[head].text.toLowerCase())
    )
      head++
    const firstWord = significant[head].text.toLowerCase()
    const secondWord = significant[head + 1]?.text.toLowerCase() ?? ''

    let lineDepth = depth
    const closesProcedure =
      firstWord === 'end' && ['sub', 'function', 'property', 'type', 'enum'].includes(secondWord)
    const closesBlock = firstWord === 'end' && ['if', 'with', 'select'].includes(secondWord)
    const isBranch = firstWord === 'else' || firstWord === 'elseif' || firstWord === 'case'
    const isCloser = CLOSERS.has(firstWord) || closesBlock || closesProcedure

    if (isCloser && lineDepth > 0) lineDepth--

    const indent = ' '.repeat(
      Math.max(0, lineDepth * indentSize + (previousContinued ? indentSize : 0))
    )
    output.push(indent + line.trim())

    if (isBranch) {
      depth = lineDepth + 1
    } else if (isCloser) {
      depth = lineDepth
    } else if (firstWord === 'if') {
      const thenIndex = significant.findIndex((token) => token.text.toLowerCase() === 'then')
      if (thenIndex === significant.length - 1) depth = lineDepth + 1
    } else if (OPENERS.has(firstWord) || PROCEDURE_OPENERS.has(firstWord)) {
      depth = lineDepth + 1
    }

    previousContinued = endsWithContinuation(rawLine)
  }

  // Trim trailing blank lines.
  while (output.length > 0 && output[output.length - 1] === '') output.pop()
  return `${output.join('\n')}\n`
}

function significantTokens(line: string): ReturnType<typeof tokenize> {
  return tokenize(line).filter((token) => token.kind !== 'comment' && token.kind !== 'newline')
}

function endsWithContinuation(line: string): boolean {
  return /[ \t]_[ \t]*$/.test(line)
}

function uppercaseKeywords(line: string): string {
  const tokens = tokenize(line)
  let result = ''
  let cursor = 0
  for (const token of tokens) {
    if (token.kind !== 'keyword') continue
    const canonical = KEYWORD_CASE[token.text.toLowerCase()]
    if (!canonical) continue
    const start = token.range.start.column - 1
    result += line.slice(cursor, start) + canonical
    cursor = start + token.text.length
  }
  result += line.slice(cursor)
  return result
}

/** Formats a selected range only, keeping surrounding lines intact. */
export function formatRange(source: string, startLine: number, endLine: number): string {
  const lines = source.replace(/\r\n/g, '\n').split('\n')
  const before = lines.slice(0, Math.max(0, startLine - 1)).join('\n')
  const slice = lines.slice(Math.max(0, startLine - 1), endLine).join('\n')
  const after = lines.slice(endLine).join('\n')
  const formatted = formatModule(slice).replace(/\n$/, '')
  let result = formatted
  if (before.length > 0) result = `${before}\n${result}`
  if (after.length > 0) result = `${result}\n${after}`
  return result
}
