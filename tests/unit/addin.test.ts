import { readFileSync } from 'node:fs'
import JSZip from 'jszip'
import { describe, expect, it } from 'vitest'
import { convertPackageToAddin, isAddinPackage } from '../../src/core/vba/ovba/addin'
import { readVbaProject } from '../../src/core/vba/ovba/reader'

describe('conversão .xlsm → .xlam', () => {
  it('troca o tipo de conteúdo, preserva módulos e mantém o pacote legível', async () => {
    const source = new Uint8Array(readFileSync('tests/fixtures/sample.xlsm'))
    const addin = await convertPackageToAddin(source)

    expect(await isAddinPackage(addin)).toBe(true)
    const zip = await JSZip.loadAsync(addin)
    const types = await zip.file('[Content_Types].xml')?.async('text')
    expect(types).toContain('application/vnd.ms-excel.addin.macroEnabled.main+xml')
    expect(types).not.toContain('application/vnd.ms-excel.sheet.macroEnabled.main+xml')
    expect(zip.file('xl/vbaProject.bin')).toBeTruthy()

    const reread = await readVbaProject(addin, 'sample.xlam')
    expect(reread.containerKind).toBe('zip')
    expect(reread.project.modules).toHaveLength(10)
  })

  it('recusa um pacote que não seja um livro macro-enabled', async () => {
    const zip = new JSZip()
    zip.file('[Content_Types].xml', '<Types/>')
    const bytes = await zip.generateAsync({ type: 'uint8array' })
    await expect(convertPackageToAddin(bytes)).rejects.toThrow(/macro-enabled/)
  })

  it('recusa texto que não seja ZIP', async () => {
    await expect(convertPackageToAddin(new TextEncoder().encode('not a zip'))).rejects.toThrow(
      /OOXML/
    )
  })
})
