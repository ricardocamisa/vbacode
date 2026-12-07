import { describe, expect, it } from 'vitest'
import { searchProject } from '../../src/core/vba/analysis/search'

const MODULES = [
  {
    id: 'm1',
    name: 'Clientes.bas',
    content: `Attribute VB_Name = "Clientes"
Option Explicit

Public Sub AtualizarClientes()
  Dim total As Long
  total = 42
End Sub

Private Function CalcularTotal() As Long
  CalcularTotal = 10
End Function`
  },
  {
    id: 'm2',
    name: 'Faturacao.bas',
    content: `Option Explicit

Public Sub EmitirFatura()
  Debug.Print "AtualizarClientes"
End Sub`
  }
]

describe('pesquisa local do projecto', () => {
  it('lista módulos quando a consulta está vazia', () => {
    const hits = searchProject(MODULES, '')
    expect(hits.map((hit) => hit.moduleName)).toEqual(['Clientes.bas', 'Faturacao.bas'])
    expect(hits.every((hit) => hit.kind === 'module')).toBe(true)
  })

  it('encontra símbolos por prefixo @ e ordena-os antes do texto', () => {
    const hits = searchProject(MODULES, '@Atualizar')
    expect(hits[0]).toMatchObject({
      kind: 'symbol',
      title: 'AtualizarClientes',
      moduleId: 'm1'
    })
    expect(hits.every((hit) => hit.kind === 'symbol')).toBe(true)
  })

  it('lista todos os símbolos com @ vazio', () => {
    const hits = searchProject(MODULES, '@')
    expect(hits.map((hit) => hit.title)).toContain('EmitirFatura')
    expect(hits.every((hit) => hit.kind === 'symbol')).toBe(true)
  })

  it('encontra linhas por prefixo # com a coluna correcta', () => {
    const hits = searchProject(MODULES, '#total = 42')
    const textHit = hits.find((hit) => hit.kind === 'text')
    expect(textHit).toMatchObject({ moduleId: 'm1', line: 6 })
    expect(textHit?.column).toBeGreaterThan(0)
  })

  it('procura símbolos e linhas em maiúsculas ou minúsculas', () => {
    const hits = searchProject(MODULES, 'calcular')
    expect(hits.some((hit) => hit.kind === 'symbol' && hit.title === 'CalcularTotal')).toBe(true)
    expect(hits.some((hit) => hit.kind === 'text')).toBe(true)
  })

  it('respeita o limite de resultados', () => {
    const hits = searchProject(MODULES, 'a', 3)
    expect(hits).toHaveLength(3)
  })
})
