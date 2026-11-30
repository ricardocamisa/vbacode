import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { compressContainer } from '../../src/core/vba/ovba/compress'
import { decompressContainer } from '../../src/core/vba/ovba/decompress'
import { readVbaProject } from '../../src/core/vba/ovba/reader'

const fixture = new Uint8Array(readFileSync('tests/fixtures/sample.xlsm'))

describe('MS-OVBA compression', () => {
  it('roundtrips plain and unicode text', () => {
    for (const text of [
      'Sub Teste()\r\n    MsgBox "Olá, mundo"\r\nEnd Sub\r\n',
      "Dim açúcar As String\r\n' comentário com acentos: ção, ã, é\r\n"
    ]) {
      const bytes = new TextEncoder().encode(text)
      const container = compressContainer(bytes)
      expect(container[0]).toBe(0x01)
      expect(Array.from(decompressContainer(container).data)).toEqual(Array.from(bytes))
    }
  })

  it('rejects a container with an invalid signature', () => {
    expect(() => decompressContainer(new Uint8Array([0, 1, 2, 3, 4]))).toThrow()
  })

  it('enforces an output limit before allocating a decompression bomb', () => {
    const header = 0x3fff
    const input = new Uint8Array(2 + 2 + 4096)
    input[0] = 0x01
    input[1] = header & 0xff
    input[2] = (header >> 8) & 0xff
    expect(() => decompressContainer(input, 0, 32)).toThrow(/safety limit/i)
  })
})

describe('VBA project reader', () => {
  it('reads all modules, code page and real content from the workbook', async () => {
    const result = await readVbaProject(fixture, 'sample.xlsm')
    expect(result.project.codePage).toBe(1252)
    expect(result.project.modules).toHaveLength(10)
    const names = result.project.modules.map((module) => module.name)
    expect(names).toEqual(
      expect.arrayContaining([
        'Utils',
        'ClsSQLite',
        'Main',
        'Login',
        'modRedimensionar',
        'OutrasFuncoes'
      ])
    )
    const utils = result.project.modules.find((module) => module.name === 'Utils')!
    expect(utils.content).toContain('Public Sub CarregarMiniPautaClasseTransicao')
    expect(utils.content.startsWith('Attribute')).toBe(false)
    expect(utils.attributes[0]).toContain('VB_Name')
    expect(utils.content).toContain('Definições')
    expect(result.project.warnings.some((warning) => warning.includes('UTF-8'))).toBe(true)
  })
})
