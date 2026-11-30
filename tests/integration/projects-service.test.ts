import { copyFileSync, mkdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import JSZip from 'jszip'

const mocks = vi.hoisted(() => ({
  userData: '',
  openPath: '',
  savePath: '',
  directory: ''
}))

vi.mock('electron', () => ({
  app: { getPath: () => mocks.userData },
  dialog: {
    showOpenDialog: vi.fn(async () => ({
      canceled: false,
      filePaths: [mocks.openPath || mocks.directory]
    })),
    showSaveDialog: vi.fn(async () => ({ canceled: false, filePath: mocks.savePath }))
  },
  BrowserWindow: {
    getFocusedWindow: () => null,
    getAllWindows: () => []
  },
  safeStorage: {
    isEncryptionAvailable: () => false,
    encryptString: () => Buffer.from(''),
    decryptString: () => ''
  }
}))

import {
  exportAddin,
  exportAllModules,
  listBackups,
  openProjectDialog,
  restoreBackup,
  saveProject
} from '../../src/main/services/projects'
import { isAddinPackage } from '../../src/core/vba/ovba/addin'
import { readVbaProject } from '../../src/core/vba/ovba/reader'

const workspace = join(tmpdir(), `vbacode-service-${process.pid}-${Date.now()}`)
const projectPath = join(workspace, 'Servico.xlsm')

beforeAll(() => {
  mkdirSync(workspace, { recursive: true })
  copyFileSync('tests/fixtures/sample.xlsm', projectPath)
  mocks.userData = workspace
  mocks.openPath = projectPath
  mocks.directory = workspace
})

afterAll(() => {
  rmSync(workspace, { recursive: true, force: true })
})

describe('project persistence service guards', () => {
  it('opens a real workbook and saves it atomically', async () => {
    const opened = await openProjectDialog()
    expect(opened?.project.modules).toHaveLength(10)
    const before = readFileSync(projectPath).length
    const result = await saveProject({ path: projectPath, modules: [] })
    expect(result.path).toBe(projectPath)
    expect(result.backupPath).toBeTruthy()
    expect(readFileSync(projectPath).length).toBeGreaterThan(before / 2)
    expect(result.project.modules).toHaveLength(10)
  })

  it('rejects a renderer-supplied path that is not the active project', async () => {
    await expect(saveProject({ path: join(workspace, 'outro.xlsm'), modules: [] })).rejects.toThrow(
      /caminho não corresponde/i
    )
  })

  it('writes and verifies a RibbonX customUI part', async () => {
    const xml =
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
      '<!-- Managed by VBA Code. Visual edits can rewrite this customUI part. -->\n' +
      '<customUI xmlns="http://schemas.microsoft.com/office/2006/01/customui"><ribbon><tabs>' +
      '<tab id="tabServico" label="Serviço"><group id="grpServico" label="Acções">' +
      '<button id="btnServico" label="Executar" onAction="RibbonServico" size="large" />' +
      '</group></tab></tabs></ribbon></customUI>\n'
    const result = await saveProject({ path: projectPath, modules: [], ribbon: { xml } })
    expect(result.project.ribbon?.content.replace(/\r\n/g, '\n')).toBe(xml)
    expect(result.project.ribbon?.sourceStreamPath).toBe('customUI/customUI.xml')

    // Regressão real: um Target absoluto ("/customUI/...") faz o Excel ignorar
    // a parte Ribbon sem avisar. OPC exige um destino relativo.
    const zip = await JSZip.loadAsync(readFileSync(projectPath))
    const rels = await zip.file('_rels/.rels')?.async('text')
    expect(rels).toContain('Target="customUI/customUI.xml"')
    expect(rels).not.toContain('Target="/customUI')
  })

  it('rejects Save As to a different Office container format', async () => {
    mocks.savePath = join(workspace, 'Convertido.xlsx')
    await expect(saveProject({ saveAs: true, modules: [] })).rejects.toThrow(/mesmo formato/i)
  })

  it('rejects invalid module names before writing', async () => {
    await expect(
      saveProject({
        path: projectPath,
        modules: [
          {
            id: 'module:novo',
            name: 'Nome/Invalido',
            streamName: 'Nome',
            kind: 'module',
            content: 'Option Explicit\n',
            attributes: []
          }
        ]
      })
    ).rejects.toThrow(/nome inválido/i)
  })

  it('refuses to export a module name that escapes the target directory', async () => {
    await expect(
      exportAllModules([
        { name: '../evil', kind: 'module', content: 'Option Explicit\n', attributes: [] }
      ])
    ).rejects.toThrow(/inválido/i)
  })

  it('exports an .xlam add-in, preserves modules and verifies the package', async () => {
    mocks.savePath = join(workspace, 'Servico.xlam')
    const result = await exportAddin()
    expect(result?.path).toBe(join(workspace, 'Servico.xlam'))
    const bytes = new Uint8Array(readFileSync(join(workspace, 'Servico.xlam')))
    expect(await isAddinPackage(bytes)).toBe(true)
    const reread = await readVbaProject(bytes, 'Servico.xlam')
    expect(reread.project.modules).toHaveLength(10)
    expect(result?.size).toBe(bytes.length)
  })

  it('lists backups and restores one with a validated path', async () => {
    const backups = await listBackups()
    expect(backups.length).toBeGreaterThan(0)
    expect(backups[0].path).toContain('Servico-')
    await expect(restoreBackup(join(workspace, 'outro.xlsm'))).rejects.toThrow(
      /fora da pasta gerida/i
    )
    const restored = await restoreBackup(backups[0].path)
    expect(restored.project.modules).toHaveLength(10)
    expect(restored.path).toBe(projectPath)
  })
})
