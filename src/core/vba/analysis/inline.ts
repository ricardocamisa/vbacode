/**
 * Local, deterministic inline completion for VBA block constructs.
 *
 * The suggestion is deliberately conservative: it only appears when the
 * cursor is at the end of a line that opens a block and the closing line is
 * not already present. It never guesses identifiers or types.
 */

const CLOSERS: Array<{ pattern: RegExp; closer: string }> = [
  {
    pattern:
      /^(?:(?:Public|Private|Friend)\s+)?(?:Static\s+)?Sub\s+[A-Za-z_]\w*\s*(?:\([^)]*\))?$/i,
    closer: 'End Sub'
  },
  {
    pattern:
      /^(?:(?:Public|Private|Friend)\s+)?(?:Static\s+)?Function\s+[A-Za-z_]\w*\s*(?:\([^)]*\))?(?:\s+As\s+[A-Za-z_]\w*)?$/i,
    closer: 'End Function'
  },
  {
    pattern:
      /^(?:(?:Public|Private|Friend)\s+)?(?:Static\s+)?Property\s+(?:Get|Let|Set)\s+[A-Za-z_]\w*\s*(?:\([^)]*\))?(?:\s+As\s+[A-Za-z_]\w*)?$/i,
    closer: 'End Property'
  },
  { pattern: /^If\b.*\bThen$/i, closer: 'End If' },
  { pattern: /^For\b.*$/i, closer: 'Next' },
  { pattern: /^Do(?:\s+(?:While|Until)\b.*)?$/i, closer: 'Loop' },
  { pattern: /^With\b.*$/i, closer: 'End With' },
  { pattern: /^Select\s+Case\b.*$/i, closer: 'End Select' },
  { pattern: /^Type\s+[A-Za-z_]\w*$/i, closer: 'End Type' },
  { pattern: /^Enum\s+[A-Za-z_]\w*$/i, closer: 'End Enum' },
  { pattern: /^While\b.*$/i, closer: 'Wend' }
]

const CONTINUATION =
  /^(?:Else|ElseIf|Case\b|Next\b|Loop\b|Wend\b|End\s+(?:Sub|Function|Property|If|With|Select|Type|Enum))\b/i

function lineStart(source: string, offset: number): number {
  const index = source.lastIndexOf('\n', Math.max(0, offset - 1))
  return index < 0 ? 0 : index + 1
}

function lineEnd(source: string, offset: number): number {
  const index = source.indexOf('\n', offset)
  return index < 0 ? source.length : index
}

function isInsideString(line: string): boolean {
  let quotes = 0
  for (const char of line) if (char === '"') quotes += 1
  return quotes % 2 === 1
}

function nextMeaningfulLine(source: string, offset: number): string {
  const end = lineEnd(source, offset)
  const rest = source.slice(end + 1)
  for (const raw of rest.split('\n')) {
    const line = raw.trim()
    if (line) return line
  }
  return ''
}

export function localInlineSuggestion(source: string, offset: number): string | null {
  const safeOffset = Math.max(0, Math.min(source.length, offset))
  const start = lineStart(source, safeOffset)
  const end = lineEnd(source, safeOffset)
  const beforeCursor = source.slice(start, safeOffset)
  const afterCursor = source.slice(safeOffset, end)
  if (afterCursor.trim()) return null

  const line = beforeCursor.trim()
  if (!line || line.startsWith("'")) return null
  if (line.includes("'")) return null
  if (isInsideString(line)) return null
  if (/^Attribute\s+/i.test(line)) return null

  const next = nextMeaningfulLine(source, safeOffset)
  if (next && CONTINUATION.test(next)) return null

  for (const rule of CLOSERS) {
    if (!rule.pattern.test(line)) continue
    const indent = beforeCursor.match(/^[\t ]*/)?.[0] ?? ''
    return `\n${indent}${rule.closer}`
  }
  return null
}
