import { describe, expect, it } from 'vitest'
import {
  LIBRARY_ENTRIES,
  applyTemplatePlaceholders,
  findLibraryEntry,
  libraryCategories,
  listLibrary,
  searchLibrary
} from '../../src/core/vba/library'

describe('biblioteca VBA offline', () => {
  it('tem identificadores únicos e conteúdo não vazio', () => {
    const ids = LIBRARY_ENTRIES.map((entry) => entry.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const entry of LIBRARY_ENTRIES) {
      expect(entry.title.trim().length).toBeGreaterThan(0)
      expect(entry.code.trim().length).toBeGreaterThan(20)
    }
  })

  it('separa snippets de templates e ordena categorias', () => {
    expect(listLibrary('snippet').length).toBeGreaterThan(5)
    expect(listLibrary('template').length).toBeGreaterThan(2)
    expect(libraryCategories('template')).toEqual([...libraryCategories('template')].sort())
  })

  it('procura por título, resumo e etiquetas sem distinguir maiúsculas', () => {
    expect(searchLibrary('DICTIONARY').map((entry) => entry.id)).toContain(
      'snippet:dictionary-count'
    )
    expect(searchLibrary('outlook').map((entry) => entry.id)).toContain('snippet:outlook-mail')
    expect(searchLibrary('   ').length).toBe(LIBRARY_ENTRIES.length)
  })

  it('devolve cópias e não permite alterar a biblioteca original', () => {
    const entry = findLibraryEntry('snippet:error-handling')
    expect(entry).toBeDefined()
    if (!entry) return
    entry.title = 'Alterado'
    expect(findLibraryEntry('snippet:error-handling')?.title).not.toBe('Alterado')
  })

  it('substitui marcadores de template apenas nos locais previstos', () => {
    const code = applyTemplatePlaceholders('Módulo {{NOME}} por {{AUTOR}} em {{DATA}}', {
      nome: 'Vendas',
      autor: 'Equipa',
      data: '30/11/2026'
    })
    expect(code).toBe('Módulo Vendas por Equipa em 30/11/2026')
  })
})
