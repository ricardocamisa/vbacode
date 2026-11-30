import { describe, expect, it } from 'vitest'
import { analyzeModule, analyzeProject } from '../../src/core/vba/analysis/analyzer'
import { formatModule } from '../../src/core/vba/analysis/formatter'
import { parseModule } from '../../src/core/vba/analysis/parser'

const sample = `Option Explicit

Public Sub Demo()
    Dim i As Long
    Dim unused As Long
    For i = 1 To 3
        Debug.Print i
    Next i
End Sub

Private Function Add(a As Long, b As Long) As Long
    Add = a + b
End Function
`

describe('VBA parser and analyzer', () => {
  it('extracts procedures and module symbols', () => {
    const ast = parseModule(sample)
    expect(ast.optionExplicit).toBe(true)
    expect(ast.procedures.map((procedure) => procedure.name)).toEqual(['Demo', 'Add'])
    expect(ast.symbols.some((symbol) => symbol.name === 'Add' && symbol.isPublic === false)).toBe(
      true
    )
  })

  it('reports unused locals but accepts loop counters', () => {
    const diagnostics = analyzeModule(sample)
    const unused = diagnostics.filter((diagnostic) => diagnostic.code === 'VB006')
    expect(unused.map((diagnostic) => diagnostic.message).join(' ')).toContain('unused')
    expect(unused.map((diagnostic) => diagnostic.message).join(' ')).not.toContain('i ')
  })

  it('reports an unterminated block and a missing Option Explicit', () => {
    const codes = analyzeModule('Sub Broken()\n    If True Then\nEnd Sub\n').map(
      (item) => item.code
    )
    expect(codes).toContain('VB001')
    expect(codes).toContain('VB010')
  })

  it('parses Property Get/Let/Set with their mode and return type', () => {
    const ast = parseModule(`Option Explicit

Public Property Get Nome() As String
End Property

Public Property Let Nome(ByVal value As String)
End Property

Public Property Set Nome(ByVal value As Object)
End Property
`)
    expect(ast.procedures.map((procedure) => procedure.propertyMode)).toEqual(['get', 'let', 'set'])
    expect(ast.procedures.map((procedure) => procedure.name)).toEqual(['Nome', 'Nome', 'Nome'])
    expect(ast.procedures[0].returnType).toBe('String')
  })

  it('keeps module Dim private and honours Private Type/Enum', () => {
    const ast = parseModule(`Option Explicit
Dim counter As Long
Private Type Par
    x As Long
End Type
Private Enum Modo
    A
End Enum
Public Const Answer As Long = 42
`)
    expect(ast.symbols.find((symbol) => symbol.name === 'counter')?.isPublic).toBe(false)
    expect(ast.symbols.find((symbol) => symbol.name === 'Par')?.isPublic).toBe(false)
    expect(ast.symbols.find((symbol) => symbol.name === 'Modo')?.isPublic).toBe(false)
    expect(ast.symbols.find((symbol) => symbol.name === 'Answer')?.isPublic).toBe(true)
  })

  it('flags duplicate parameters and unreachable statements', () => {
    const diagnostics = analyzeModule(`Option Explicit
Public Sub Duplicado(a As Long, a As Long)
    Exit Sub
    Debug.Print a
End Sub
`)
    const codes = diagnostics.map((diagnostic) => diagnostic.code)
    expect(codes).toContain('VB012')
    expect(codes).toContain('VB013')
  })

  it('accepts a name declared in another module when analysing the project', () => {
    const results = analyzeProject([
      {
        id: 'a',
        name: 'ModuloA',
        content: 'Option Explicit\nPublic Sub Usa()\n    Valor = 1\nEnd Sub\n'
      },
      {
        id: 'b',
        name: 'ModuloB',
        content: 'Option Explicit\nPublic Sub Valor()\nEnd Sub\n'
      }
    ])
    expect(results.get('a')?.some((diagnostic) => diagnostic.code === 'VB005')).toBe(false)
    expect(results.size).toBe(2)
  })
})

describe('VBA formatter', () => {
  it('uppercases keywords, indents and is idempotent', () => {
    const formatted = formatModule(
      'sub demo()\ndim x as long\nif x > 0 then\nx = x + 1\nend if\nend sub'
    )
    expect(formatted).toContain('Sub demo()')
    expect(formatted).toContain('    If x > 0 Then')
    expect(formatModule(formatted)).toBe(formatted)
  })
})
