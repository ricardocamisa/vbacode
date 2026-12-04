import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { listRunnableMacros } from '../../src/core/vba/runtime'
import { readVbaProject } from '../../src/core/vba/ovba/reader'

const fixture = new Uint8Array(readFileSync('tests/fixtures/sample.xlsm'))

describe('runnable macro discovery', () => {
  it('includes public parameterless procedures and excludes private or parametrised ones', async () => {
    const read = await readVbaProject(fixture, 'sample.xlsm')
    const macros = listRunnableMacros(read.project)
    expect(macros.some((macro) => macro.qualified === 'OutrasFuncoes.AddFormulas')).toBe(true)
    expect(
      macros.some((macro) => macro.qualified === 'Utils.CarregarMiniPautaClasseTransicao')
    ).toBe(false)
    expect(macros.some((macro) => macro.name === 'CarregarMiniPautaClasseTransica')).toBe(false)
    expect(macros.every((macro) => !macro.name.toLowerCase().startsWith('private'))).toBe(true)
  })
})
