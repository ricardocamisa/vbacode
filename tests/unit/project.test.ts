import { describe, expect, it } from 'vitest'
import { ensureUniqueName, exportModuleText, parseImportedModule } from '../../src/core/vba/project'
import { isValidModuleName } from '../../src/core/vba/model'
import type { VbaModule } from '../../src/core/vba/model'

describe('module import/export', () => {
  it('parses attributes, name and body from a .bas file', () => {
    const imported = parseImportedModule(
      'Helpers.bas',
      'Attribute VB_Name = "Helpers"\r\nOption Explicit\r\n\r\nPublic Sub Hello()\r\nEnd Sub\r\n'
    )
    expect(imported.name).toBe('Helpers')
    expect(imported.kind).toBe('module')
    expect(imported.attributes[0]).toContain('VB_Name')
    expect(imported.content).toContain('Public Sub Hello()')
    expect(imported.warnings).toHaveLength(0)
  })

  it('warns that a text form has no designer payload', () => {
    const imported = parseImportedModule(
      'Login.frm',
      'Attribute VB_Name = "Login"\r\nSub X()\r\nEnd Sub'
    )
    expect(imported.kind).toBe('form')
    expect(imported.warnings.join(' ')).toContain('designer')
  })

  it('roundtrips export text with attributes and body', () => {
    const module: VbaModule = {
      id: 'm1',
      name: 'Utils',
      streamName: 'Utils',
      kind: 'module',
      content: 'Option Explicit\nPublic Sub A()\nEnd Sub\n',
      attributes: ['Attribute VB_Name = "Utils"'],
      codePage: 1252
    }
    const text = exportModuleText(module)
    expect(text).toContain('Attribute VB_Name = "Utils"')
    expect(text).toContain('Public Sub A()')
    expect(text.replace(/\r\n/g, '\n')).toBe(
      'Attribute VB_Name = "Utils"\nOption Explicit\nPublic Sub A()\nEnd Sub\n'
    )
  })

  it('validates VBA identifiers and creates unique names', () => {
    expect(isValidModuleName('Modulo_1')).toBe(true)
    expect(isValidModuleName('1Modulo')).toBe(false)
    expect(isValidModuleName('Módulo')).toBe(false)
    const project = {
      name: 'VBAProject',
      codePage: 1252,
      modules: [
        {
          id: 'm1',
          name: 'Utils',
          streamName: 'Utils',
          kind: 'module',
          content: '',
          attributes: []
        }
      ],
      warnings: []
    } as unknown as Parameters<typeof ensureUniqueName>[0]
    expect(ensureUniqueName(project, 'Utils')).toBe('Utils1')
    expect(ensureUniqueName(project, 'Novo')).toBe('Novo')
  })
})
