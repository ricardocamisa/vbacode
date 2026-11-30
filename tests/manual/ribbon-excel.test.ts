import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { readVbaProject } from '../../src/core/vba/ovba/reader'
import { writeVbaProject } from '../../src/core/vba/ovba/writer'
import { convertPackageToAddin } from '../../src/core/vba/ovba/addin'

const enabled = process.env.VBACODE_EXCEL_CHECK === '1'

describe('manual RibbonX Excel check', () => {
  it.skipIf(!enabled)('writes a workbook with a visible custom tab for Excel to open', async () => {
    const directory = join(process.cwd(), 'tmp')
    mkdirSync(directory, { recursive: true })
    const target = join(directory, 'RibbonCheck.xlsm')
    copyFileSync('tests/fixtures/sample.xlsm', target)

    const raw = new Uint8Array(readFileSync(target))
    const opened = await readVbaProject(raw, 'RibbonCheck.xlsm')
    const xml =
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
      '<customUI xmlns="http://schemas.microsoft.com/office/2006/01/customui">' +
      '<ribbon><tabs><tab id="tabVbaCode" label="VBA Code">' +
      '<group id="grpVbaCode" label="Automação">' +
      '<button id="btnExecutar" label="Executar" size="large" imageMso="Play" onAction="RibbonExecutar" screentip="Executa a rotina principal" />' +
      '<button id="btnActualizar" label="Actualizar" size="large" imageMso="Refresh" onAction="RibbonActualizar" />' +
      '</group></tab></tabs></ribbon></customUI>\n'

    const result = await writeVbaProject(
      {
        container: opened.vbaContainer,
        package: opened.rawFile,
        entryName: opened.zipEntryName,
        ribbon: { xml }
      },
      opened.project,
      []
    )
    writeFileSync(target, result.bytes)
    const addin = await convertPackageToAddin(result.bytes)
    writeFileSync(join(directory, 'RibbonCheck.xlam'), addin)
    expect(result.warnings.join(' ')).not.toMatch(/ribbon/i)
    expect(readFileSync(target).length).toBeGreaterThan(1000)
  })
})
