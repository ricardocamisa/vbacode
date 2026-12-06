import { describe, expect, it } from 'vitest'
import { localInlineSuggestion } from '../../src/core/vba/analysis/inline'

function after(line: string, indent = ''): [string, number] {
  const source = `${indent}${line}`
  return [source, source.length]
}

describe('VBA local inline suggestions', () => {
  it('closes procedures, conditionals and loops', () => {
    expect(localInlineSuggestion(...after('Sub Demo()'))).toBe('\nEnd Sub')
    expect(localInlineSuggestion(...after('If x > 0 Then'))).toBe('\nEnd If')
    expect(localInlineSuggestion(...after('For i = 1 To 3'))).toBe('\nNext')
  })

  it('preserves the indentation and handles nested blocks', () => {
    expect(localInlineSuggestion(...after('If ready Then', '    '))).toBe('\n    End If')
  })

  it('does not suggest when the closer is already there', () => {
    const source = 'If ready Then\n    End If'
    expect(localInlineSuggestion(source, 'If ready Then'.length)).toBeNull()
    const withElse = 'If ready Then\nElse'
    expect(localInlineSuggestion(withElse, 'If ready Then'.length)).toBeNull()
  })

  it('ignores comments, strings and inline statements', () => {
    expect(localInlineSuggestion(...after("' If ready Then"))).toBeNull()
    expect(localInlineSuggestion(...after('If x Then y = 1'))).toBeNull()
    expect(localInlineSuggestion(...after('If x = "a Then'))).toBeNull()
  })

  it('does not suggest in the middle of a line', () => {
    const source = 'If ready Then    '
    expect(localInlineSuggestion(source, 'If ready Then'.length)).toBe('\nEnd If')
    expect(localInlineSuggestion('If ready Then  x', 13)).toBeNull()
  })
})
