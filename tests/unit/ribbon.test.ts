import { describe, expect, it } from 'vitest'
import {
  buildRibbonXml,
  countRibbonControls,
  createEmptyRibbon,
  generateCallbackBlock,
  parseRibbonXml,
  RIBBON_MANAGED_MARKER,
  RibbonXmlError,
  validateRibbonDefinition
} from '../../src/core/vba/ribbon'

describe('RibbonX model', () => {
  it('builds and parses a managed ribbon roundtrip', () => {
    const definition = createEmptyRibbon()
    const xml = buildRibbonXml(definition)
    expect(xml).toContain(RIBBON_MANAGED_MARKER)
    expect(xml).toContain('http://schemas.microsoft.com/office/2006/01/customui')
    const parsed = parseRibbonXml(xml, 'customUI/customUI.xml')
    expect(parsed.managed).toBe(true)
    expect(parsed.tabs).toHaveLength(1)
    expect(parsed.tabs[0].label).toBe('VBA Code')
    expect(parsed.tabs[0].groups[0].controls[0].callback).toBe('RibbonExecutar')
    expect(countRibbonControls(parsed)).toBe(1)
  })

  it('escapes labels and preserves control properties', () => {
    const definition = createEmptyRibbon()
    definition.tabs[0].label = 'Vendas & "Metas"'
    definition.tabs[0].groups[0].controls[0].supertip = '<Executa o relatório>'
    const xml = buildRibbonXml(definition)
    expect(xml).toContain('Vendas &amp; &quot;Metas&quot;')
    const parsed = parseRibbonXml(xml)
    expect(parsed.tabs[0].label).toBe('Vendas & "Metas"')
    expect(parsed.tabs[0].groups[0].controls[0].supertip).toBe('<Executa o relatório>')
  })

  it('reports unsupported built-in tabs instead of pretending to roundtrip them', () => {
    const xml =
      '<customUI xmlns="http://schemas.microsoft.com/office/2006/01/customui"><ribbon><tabs>' +
      '<tab idMso="TabHome" visible="false"/>' +
      '</tabs></ribbon></customUI>'
    const parsed = parseRibbonXml(xml)
    expect(parsed.managed).toBe(false)
    expect(parsed.unsupported.join(' ')).toContain('idMso')
  })

  it('rejects invalid callback identifiers and duplicate callbacks', () => {
    const definition = createEmptyRibbon()
    definition.tabs[0].groups[0].controls[0].callback = '1-invalid'
    expect(() => generateCallbackBlock(definition, '')).not.toThrow()
    const block = generateCallbackBlock(definition, '')
    expect(block.generated).toHaveLength(0)
    expect(block.warnings.join(' ')).toContain('inválido')

    definition.tabs[0].groups[0].controls[0].callback = 'RibbonExecutar'
    definition.tabs[0].groups[0].controls.push({
      kind: 'button',
      id: 'btnDuplicado',
      label: 'Duplicado',
      callback: 'RibbonExecutar'
    })
    const duplicate = generateCallbackBlock(definition, '')
    expect(duplicate.warnings.join(' ')).toContain('repetido')
  })

  it('generates distinct signatures and skips existing declarations', () => {
    const definition = createEmptyRibbon()
    definition.tabs[0].groups[0].controls = [
      { kind: 'button', id: 'btn1', label: 'Um', callback: 'RibbonUm', size: 'large' },
      { kind: 'toggleButton', id: 'btn2', label: 'Dois', callback: 'RibbonDois' },
      { kind: 'editBox', id: 'edit1', label: 'Texto', callback: 'RibbonTexto' }
    ]
    const block = generateCallbackBlock(
      definition,
      'Private Sub RibbonUm(control As IRibbonControl)\nEnd Sub\n'
    )
    expect(block.skipped).toContain('RibbonUm')
    expect(block.text).toContain('Sub RibbonDois(control As IRibbonControl, pressed As Boolean)')
    expect(block.text).toContain('Sub RibbonTexto(control As IRibbonControl, text As String)')
    expect(block.generated).toEqual(['RibbonDois', 'RibbonTexto'])
  })

  it('enforces structural limits', () => {
    const definition = createEmptyRibbon()
    definition.tabs[0].groups[0].controls[0].label = ''
    expect(() => validateRibbonDefinition(definition)).toThrow(RibbonXmlError)
    definition.tabs[0].groups[0].controls[0].label = 'OK'
    for (let index = 0; index < 600; index++) {
      definition.tabs[0].groups[0].controls.push({
        kind: 'button',
        id: `btn${index}`,
        label: `Botão ${index}`,
        callback: `Ribbon${index}`
      })
    }
    expect(() => validateRibbonDefinition(definition)).toThrow(/Demasiados controlos/)
  })
})
