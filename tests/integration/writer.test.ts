import { readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import * as CFB from 'cfb'
import { readVbaProject } from '../../src/core/vba/ovba/reader'
import { writeVbaProject } from '../../src/core/vba/ovba/writer'

const fixture = new Uint8Array(readFileSync('tests/fixtures/sample.xlsm'))

function formStreams(container: Uint8Array, name: string): Map<string, string> {
  const cfb = CFB.read(container, { type: 'array' })
  const prefix = `root entry/${name.toLowerCase()}/`
  const result = new Map<string, string>()
  for (let index = 0; index < cfb.FullPaths.length; index++) {
    const entry = cfb.FileIndex[index]
    if (entry.type !== 2 || !entry.content) continue
    const bytes = entry.content as ArrayLike<number>
    if (bytes.length === 0) continue
    const path = cfb.FullPaths[index]
      .split(String.fromCharCode(1))
      .join('')
      .split(String.fromCharCode(3))
      .join('')
      .toLowerCase()
    if (!path.startsWith(prefix)) continue
    result.set(path.slice(prefix.length), Buffer.from(bytes).toString('base64'))
  }
  return result
}

describe('OVBA write roundtrip on a real workbook', () => {
  it('exposes form caption and dimensions without decoding controls', async () => {
    const read = await readVbaProject(fixture, 'sample.xlsm')
    const login = read.project.modules.find((module) => module.name === 'Login')!
    expect(login.form?.caption).toBe('Autenticação')
    expect(login.form?.width).toBe(6210)
    expect(login.form?.height).toBe(5145)
    expect(login.form?.hasBinaryDesigner).toBe(true)
  })

  it('preserves every byte of the form designer when code is edited', async () => {
    const read = await readVbaProject(fixture, 'sample.xlsm')
    const beforeLogin = formStreams(read.vbaContainer, 'Login')
    const beforeMain = formStreams(read.vbaContainer, 'Main')
    expect(beforeLogin.size).toBeGreaterThan(3)
    expect(beforeMain.size).toBeGreaterThan(3)

    const utils = read.project.modules.find((module) => module.name === 'Utils')!
    const out = await writeVbaProject(
      { container: read.vbaContainer, package: fixture, entryName: read.zipEntryName },
      read.project,
      [{ module: { ...utils, content: `${utils.content}\n' designer guard\n` }, original: utils }]
    )

    const after = await readVbaProject(out.bytes, 'designer-guard.xlsm')
    expect(formStreams(after.vbaContainer, 'Login')).toEqual(beforeLogin)
    expect(formStreams(after.vbaContainer, 'Main')).toEqual(beforeMain)
  })

  it('preserves the form designer when only form code changes', async () => {
    const read = await readVbaProject(fixture, 'sample.xlsm')
    const before = formStreams(read.vbaContainer, 'Login')
    const form = read.project.modules.find((module) => module.name === 'Login')!
    const out = await writeVbaProject(
      { container: read.vbaContainer, package: fixture, entryName: read.zipEntryName },
      read.project,
      [
        {
          module: { ...form, content: `${form.content}\nPrivate Sub DesignerGuard()\nEnd Sub\n` },
          original: form
        }
      ]
    )
    const after = await readVbaProject(out.bytes, 'form-code.xlsm')
    expect(formStreams(after.vbaContainer, 'Login')).toEqual(before)
  })

  it('preserves every untouched module', async () => {
    const read = await readVbaProject(fixture, 'sample.xlsm')
    expect(read.project.modules).toHaveLength(10)
    const utils = read.project.modules.find((module) => module.name === 'Utils')!
    const out = await writeVbaProject(
      { container: read.vbaContainer, package: fixture, entryName: read.zipEntryName },
      read.project,
      [{ module: { ...utils, content: `${utils.content}\n' marca de teste\n` }, original: utils }]
    )
    const again = await readVbaProject(out.bytes, 'edited.xlsm')
    expect(again.project.modules).toHaveLength(10)
    expect(again.project.modules.find((module) => module.name === 'Utils')?.content).toContain(
      'marca de teste'
    )
    for (const original of read.project.modules.filter((module) => module.name !== 'Utils')) {
      const copy = again.project.modules.find((module) => module.name === original.name)
      expect(copy?.content).toBe(original.content)
    }
    writeFileSync(join(tmpdir(), 'vbacode-edit.xlsm'), out.bytes)
  })

  it('adds and renames modules without losing others', async () => {
    const read = await readVbaProject(fixture, 'sample.xlsm')
    const outras = read.project.modules.find((module) => module.name === 'OutrasFuncoes')!
    const added = {
      id: 'module:novoutil',
      name: 'NovoUtil',
      streamName: 'NovoUtil',
      kind: 'module' as const,
      content:
        'Option Explicit\n\nPublic Function Soma(a As Long, b As Long) As Long\n    Soma = a + b\nEnd Function\n',
      attributes: ['Attribute VB_Name = "NovoUtil"'],
      codePage: 1252,
      isNew: true
    }
    const out = await writeVbaProject(
      { container: read.vbaContainer, package: fixture, entryName: read.zipEntryName },
      read.project,
      [
        {
          module: { ...outras, name: 'FuncoesExtra' },
          original: outras,
          renamedFrom: 'OutrasFuncoes'
        },
        { module: added }
      ]
    )
    const again = await readVbaProject(out.bytes, 'renamed.xlsm')
    expect(again.project.modules).toHaveLength(11)
    expect(again.project.modules.some((module) => module.name === 'FuncoesExtra')).toBe(true)
    expect(again.project.modules.some((module) => module.name === 'OutrasFuncoes')).toBe(false)
    expect(again.project.modules.find((module) => module.name === 'NovoUtil')?.content).toContain(
      'Soma = a + b'
    )
    writeFileSync(join(tmpdir(), 'vbacode-add.xlsm'), out.bytes)
  })

  it('deletes streams, dir entries and PROJECT declarations', async () => {
    const read = await readVbaProject(fixture, 'sample.xlsm')
    const target = read.project.modules.find((module) => module.name === 'modRedimensionar')!
    const out = await writeVbaProject(
      { container: read.vbaContainer, package: fixture, entryName: read.zipEntryName },
      read.project,
      [],
      [target]
    )
    const again = await readVbaProject(out.bytes, 'deleted.xlsm')
    expect(again.project.modules).toHaveLength(9)
    expect(again.project.modules.some((module) => module.name === 'modRedimensionar')).toBe(false)
    expect(
      again.project.modules.find((module) => module.name === 'Utils')?.content.length
    ).toBeGreaterThan(1000)
    writeFileSync(join(tmpdir(), 'vbacode-delete.xlsm'), out.bytes)
  })

  it('refuses to recreate a module deleted in the same write', async () => {
    const read = await readVbaProject(fixture, 'sample.xlsm')
    const target = read.project.modules.find((module) => module.name === 'modRedimensionar')!
    const replacement = {
      id: 'module:modRedimensionar:novo',
      name: 'modRedimensionar',
      streamName: 'modRedimensionar',
      kind: 'module' as const,
      content: 'Option Explicit\n\nPublic Sub Refeito()\nEnd Sub\n',
      attributes: ['Attribute VB_Name = "modRedimensionar"'],
      codePage: 1252,
      isNew: true
    }
    await expect(
      writeVbaProject(
        { container: read.vbaContainer, package: fixture, entryName: read.zipEntryName },
        read.project,
        [{ module: replacement }],
        [target]
      )
    ).rejects.toThrow(/mesma gravação/i)
  })

  it('renames the module stream, dir entry and PROJECTwm together', async () => {
    const read = await readVbaProject(fixture, 'sample.xlsm')
    const utils = read.project.modules.find((module) => module.name === 'Utils')!
    const out = await writeVbaProject(
      { container: read.vbaContainer, package: fixture, entryName: read.zipEntryName },
      read.project,
      [{ module: { ...utils, name: 'UtilsRenomeado' }, original: utils, renamedFrom: 'Utils' }]
    )
    const again = await readVbaProject(out.bytes, 'renamed-module.xlsm')
    writeFileSync(join(tmpdir(), 'vbacode-rename.xlsm'), out.bytes)
    expect(again.project.modules).toHaveLength(10)
    expect(again.project.modules.some((module) => module.name === 'UtilsRenomeado')).toBe(true)
    expect(again.project.modules.some((module) => module.name === 'Utils')).toBe(false)
    const cfb = CFB.read(again.vbaContainer, { type: 'array' })
    const paths = cfb.FullPaths.map((path) => path.replace(/\/$/, '').toLowerCase())
    expect(paths).toContain('root entry/vba/utilsrenomeado')
    expect(paths).not.toContain('root entry/vba/utils')
  })

  it('deletes a form code stream and its designer storage', async () => {
    const read = await readVbaProject(fixture, 'sample.xlsm')
    const form = read.project.modules.find((module) => module.name === 'Login')!
    expect(form.kind).toBe('form')
    const out = await writeVbaProject(
      { container: read.vbaContainer, package: fixture, entryName: read.zipEntryName },
      read.project,
      [],
      [form]
    )
    const again = await readVbaProject(out.bytes, 'form-deleted.xlsm')
    expect(again.project.modules).toHaveLength(9)
    expect(again.project.modules.some((module) => module.name === 'Login')).toBe(false)
    const cfb = CFB.read(again.vbaContainer, { type: 'array' })
    const paths = cfb.FullPaths.map((path) => path.replace(/\/$/, '').toLowerCase())
    expect(paths).not.toContain('root entry/login')
    expect(paths.some((path) => path.startsWith('root entry/login/'))).toBe(false)
    writeFileSync(join(tmpdir(), 'vbacode-form-delete.xlsm'), out.bytes)
  })

  it('renames a form with its designer storage', async () => {
    const read = await readVbaProject(fixture, 'sample.xlsm')
    const form = read.project.modules.find((module) => module.name === 'Login')!
    const out = await writeVbaProject(
      { container: read.vbaContainer, package: fixture, entryName: read.zipEntryName },
      read.project,
      [{ module: { ...form, name: 'LoginNovo' }, original: form, renamedFrom: 'Login' }]
    )
    const again = await readVbaProject(out.bytes, 'form-renamed.xlsm')
    writeFileSync(join(tmpdir(), 'vbacode-form-rename.xlsm'), out.bytes)
    expect(again.project.modules.some((module) => module.name === 'LoginNovo')).toBe(true)
    expect(again.project.modules.some((module) => module.name === 'Login')).toBe(false)
    const cfb = CFB.read(again.vbaContainer, { type: 'array' })
    const paths = cfb.FullPaths.map((path) => path.replace(/\/$/, '').toLowerCase())
    expect(paths).toContain('root entry/loginnovo')
    const frameIndex = paths.findIndex(
      (path) => path.includes('loginnovo') && path.includes('vbframe')
    )
    const frameText = Buffer.from(cfb.FileIndex[frameIndex].content as number[]).toString('latin1')
    expect(frameText).toContain('LoginNovo')
    expect(frameText).not.toContain('} Login ')
    expect(paths).not.toContain('root entry/login')
    expect(paths.some((path) => path.startsWith('root entry/login/'))).toBe(false)
  })

  it('refuses to delete a document module', async () => {
    const read = await readVbaProject(fixture, 'sample.xlsm')
    const document = read.project.modules.find((module) => module.name === 'Folha1')!
    await expect(
      writeVbaProject(
        { container: read.vbaContainer, package: fixture, entryName: read.zipEntryName },
        read.project,
        [],
        [document]
      )
    ).rejects.toThrow(/host document/)
  })
})
