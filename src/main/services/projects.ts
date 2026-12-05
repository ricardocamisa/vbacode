/** File system + MS-OVBA orchestration for projects (main process). */

import { app, dialog, BrowserWindow, shell } from 'electron'
import {
  copyFile,
  mkdir,
  open,
  readFile,
  readdir,
  rename,
  stat,
  unlink,
  writeFile
} from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { basename, dirname, extname, join, resolve } from 'node:path'
import { readVbaProject, ProjectReadError, type ReadResult } from '../../core/vba/ovba/reader'
import { writeVbaProject, type ModuleWrite } from '../../core/vba/ovba/writer'
import {
  convertPackageToAddin,
  isAddinPackage,
  AddinConversionError
} from '../../core/vba/ovba/addin'
import {
  exportModuleText,
  moduleFileName,
  parseImportedModule,
  type ImportedModuleText
} from '../../core/vba/project'
import type { VbaModule } from '../../core/vba/model'
import type {
  BackupInfo,
  DeletedModulePayload,
  ExportAddinResult,
  ExportModuleRequest,
  ImportModulesResult,
  OpenProjectResult,
  SaveProjectRequest,
  SaveProjectResult
} from '../../shared/api'
import { recentProjects, touchRecent } from './settings'
import iconv from 'iconv-lite'

interface OpenProjectState {
  path: string
  fileName: string
  rawFile: Uint8Array
  container: Uint8Array
  entryName?: string
  read: ReadResult
  openedAt: number
}

const projects = new Map<string, OpenProjectState>()
let activePath: string | null = null

const PROJECT_FILTERS = [
  {
    name: 'Projectos Office com VBA',
    extensions: ['xlsm', 'xlam', 'xlsb', 'xls', 'docm', 'dotm', 'pptm', 'potm']
  },
  { name: 'Todos os ficheiros', extensions: ['*'] }
]

const SUPPORTED_PROJECT_EXTENSIONS = new Set([
  '.xlsm',
  '.xlam',
  '.xlsb',
  '.xls',
  '.docm',
  '.dotm',
  '.pptm',
  '.potm'
])
const MAX_PROJECT_BYTES = 200 * 1024 * 1024
const MAX_MODULES = 5000
const MAX_TOTAL_SOURCE_CHARS = 64 * 1024 * 1024
const MAX_IMPORT_BYTES = 16 * 1024 * 1024
const MAX_IMPORT_FILES = 100
const MAX_RIBBON_BYTES = 2 * 1024 * 1024

function assertSupportedPath(path: string): void {
  const extension = extname(path).toLowerCase()
  if (!SUPPORTED_PROJECT_EXTENSIONS.has(extension)) {
    throw new Error(
      `Extensão "${extension || '(sem extensão)'}" não suportada. Use um ficheiro Office com VBA.`
    )
  }
}

function samePath(a: string, b: string): boolean {
  return resolve(a).toLowerCase() === resolve(b).toLowerCase()
}

function hasInvalidNameCharacters(name: string): boolean {
  for (let index = 0; index < name.length; index++) {
    const code = name.charCodeAt(index)
    if (code < 0x20 || code === 0x7f || name[index] === '/' || name[index] === '\\') return true
  }
  return false
}

/**
 * Excel keeps a hidden `~$` owner file next to a workbook while it is open.
 * The exact name is not guaranteed for long paths, so match the suffix as well.
 */
async function findOfficeLock(path: string): Promise<string | null> {
  try {
    const directory = dirname(path)
    const base = basename(path).toLowerCase()
    const entries = await readdir(directory)
    const candidate = entries.find((name) => {
      if (!name.startsWith('~$')) return false
      const owner = name.slice(2).toLowerCase()
      return owner === base || owner === base.slice(0, 2) || owner.endsWith(base.slice(-8))
    })
    return candidate ? join(directory, candidate) : null
  } catch {
    return null
  }
}

/**
 * A read/write handle is a second signal: some Excel configurations keep the
 * file exclusively open without leaving a `~$` file. Failure is expected when
 * Excel owns the workbook; success does not guarantee the file is unlocked.
 */
async function isFileExclusivelyLocked(path: string): Promise<boolean> {
  try {
    const handle = await open(path, 'r+')
    await handle.close()
    return false
  } catch (error) {
    return Boolean(
      error &&
      typeof error === 'object' &&
      'code' in error &&
      /EBUSY|EACCES|EPERM/.test(String((error as { code?: string }).code))
    )
  }
}

function validateModulePayload(
  payload: SaveProjectRequest['modules'][number],
  index: number
): void {
  if (typeof payload.name !== 'string' || !payload.name.trim()) {
    throw new Error(`Módulo ${index + 1}: nome vazio.`)
  }
  if (payload.name.length > 31 || hasInvalidNameCharacters(payload.name)) {
    throw new Error(`Módulo "${payload.name}": nome inválido.`)
  }
  if (typeof payload.content !== 'string') {
    throw new Error(`Módulo "${payload.name}": conteúdo inválido.`)
  }
  if (
    !Array.isArray(payload.attributes) ||
    payload.attributes.some((line) => typeof line !== 'string')
  ) {
    throw new Error(`Módulo "${payload.name}": atributos inválidos.`)
  }
  if (!['module', 'class', 'form', 'document', 'ribbon'].includes(payload.kind)) {
    throw new Error(`Módulo "${payload.name}": tipo inválido.`)
  }
}

function validateSaveRequest(request: SaveProjectRequest, state: OpenProjectState): void {
  if (!Array.isArray(request.modules) || !Array.isArray(request.deleted ?? [])) {
    throw new Error('Pedido de gravação inválido.')
  }
  if (request.modules.length > MAX_MODULES || (request.deleted?.length ?? 0) > MAX_MODULES) {
    throw new Error(`Demasiados módulos no pedido (limite ${MAX_MODULES}).`)
  }
  let totalChars = 0
  request.modules.forEach((payload, index) => {
    validateModulePayload(payload, index)
    totalChars += payload.content.length
  })
  if (totalChars > MAX_TOTAL_SOURCE_CHARS) {
    throw new Error('O conteúdo a gravar excede o limite de 64 MB de código.')
  }
  if (request.ribbon !== undefined) {
    if (typeof request.ribbon.xml !== 'string') throw new Error('XML Ribbon inválido.')
    if (Buffer.byteLength(request.ribbon.xml, 'utf8') > MAX_RIBBON_BYTES) {
      throw new Error('O customUI.xml excede o limite de 2 MB.')
    }
    if (request.ribbon.path !== undefined) {
      if (
        typeof request.ribbon.path !== 'string' ||
        !request.ribbon.path.startsWith('customUI/') ||
        !request.ribbon.path.toLowerCase().endsWith('.xml') ||
        request.ribbon.path.includes('..') ||
        request.ribbon.path.includes('\u0000') ||
        request.ribbon.path.includes('\\')
      ) {
        throw new Error('Caminho inválido para o customUI.xml.')
      }
    }
    if (!state.entryName) {
      throw new Error('RibbonX só é suportado em ficheiros OOXML, não em .xls.')
    }
  }

  const deletedNames = new Set<string>()
  for (const payload of request.deleted ?? []) {
    if (!payload.name || payload.name.length > 31) throw new Error('Módulo eliminado inválido.')
    if (payload.kind === 'document' || payload.kind === 'ribbon') {
      throw new Error(`O módulo de documento "${payload.name}" não pode ser eliminado.`)
    }
    deletedNames.add(payload.name.toLowerCase())
  }

  const finalNames = new Map<string, string>()
  for (const module of state.read.project.modules) {
    const key = module.name.toLowerCase()
    if (!deletedNames.has(key) && !deletedNames.has(module.streamName.toLowerCase())) {
      finalNames.set(key, module.name)
    }
  }
  for (const payload of request.modules) {
    if (payload.renamedFrom) finalNames.delete(payload.renamedFrom.toLowerCase())
    const key = payload.name.toLowerCase()
    const existing = finalNames.get(key)
    const isSameModule = state.read.project.modules.some(
      (module) => module.id === payload.id && module.name.toLowerCase() === key
    )
    if (existing && !isSameModule) {
      throw new Error(`Já existe um módulo com o nome "${payload.name}".`)
    }
    finalNames.set(key, payload.name)
  }
}

async function assertProjectFile(path: string): Promise<void> {
  assertSupportedPath(path)
  const info = await stat(path)
  if (!info.isFile()) throw new Error(`"${basename(path)}" não é um ficheiro regular.`)
  if (info.size > MAX_PROJECT_BYTES) {
    throw new Error(
      `O ficheiro tem ${(info.size / 1024 / 1024).toFixed(1)} MB; o limite é ${MAX_PROJECT_BYTES / 1024 / 1024} MB.`
    )
  }
}

function requireWindow(): BrowserWindow | null {
  return BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0] ?? null
}

export function activeProject(): OpenProjectState | null {
  return activePath ? (projects.get(activePath) ?? null) : null
}

async function loadProject(path: string): Promise<OpenProjectResult> {
  const started = performance.now()
  try {
    await assertProjectFile(path)
  } catch (error) {
    if (error instanceof Error && /ENOENT/.test(error.message)) {
      throw new Error(`O ficheiro "${basename(path)}" já não existe.`)
    }
    throw error
  }
  const bytes = new Uint8Array(await readFile(path))
  let read: ReadResult
  try {
    read = await readVbaProject(bytes, basename(path))
  } catch (error) {
    if (error instanceof ProjectReadError) throw new Error(error.message)
    throw new Error(
      `Não foi possível ler o projecto VBA de "${basename(path)}": ${
        error instanceof Error ? error.message : 'erro desconhecido'
      }`
    )
  }
  const state: OpenProjectState = {
    path,
    fileName: basename(path),
    rawFile: bytes,
    container: read.vbaContainer,
    entryName: read.zipEntryName,
    read,
    openedAt: Date.now()
  }
  const lockFile = await findOfficeLock(path)
  if (lockFile) {
    read.project.warnings.push(
      `O ficheiro parece estar aberto no Excel (${basename(lockFile)}). Feche-o antes de gravar para evitar conflitos.`
    )
  } else if (await isFileExclusivelyLocked(path)) {
    read.project.warnings.push(
      'O ficheiro está bloqueado por outro processo. A gravação pode falhar até o bloqueio ser libertado.'
    )
  }
  if (read.project.signatures.length > 0) {
    read.project.warnings.push(
      'Assinatura digital detectada: gravar o projeto invalida a assinatura existente; o Excel terá de a renovar.'
    )
  }
  projects.set(path, state)
  activePath = path
  touchRecent(path, state.fileName)
  const readMs = Math.round((performance.now() - started) * 10) / 10
  return {
    path,
    fileName: state.fileName,
    project: read.project,
    hasVba: read.project.modules.length > 0,
    warnings: read.project.warnings,
    readMs
  }
}

export async function openProjectDialog(): Promise<OpenProjectResult | null> {
  const window = requireWindow()
  const result = window
    ? await dialog.showOpenDialog(window, {
        title: 'Abrir projecto com VBA',
        filters: PROJECT_FILTERS,
        properties: ['openFile']
      })
    : await dialog.showOpenDialog({
        title: 'Abrir projecto com VBA',
        filters: PROJECT_FILTERS,
        properties: ['openFile']
      })
  if (result.canceled || result.filePaths.length === 0) return null
  return loadProject(result.filePaths[0])
}

export async function openProjectPath(path: string): Promise<OpenProjectResult> {
  const allowed = recentProjects().some((recent) => samePath(recent.path, path))
  if (!allowed) {
    throw new Error(
      'Por segurança, só é possível reabrir projectos presentes na lista de recentes. Use “Abrir projecto”.'
    )
  }
  if (!existsSync(path)) throw new Error(`O ficheiro "${basename(path)}" já não existe.`)
  return loadProject(path)
}

function backupDir(): string {
  return join(app.getPath('userData'), 'backups')
}

async function makeBackup(path: string): Promise<string | undefined> {
  try {
    const info = await stat(path)
    if (!info.isFile()) return undefined
    const dir = backupDir()
    await mkdir(dir, { recursive: true })
    const stamp = new Date().toISOString().replace(/[:.]/g, '-')
    const target = join(dir, `${basename(path, extname(path))}-${stamp}${extname(path)}.bak`)
    await copyFile(path, target)
    // Keep the ten most recent backups for this project.
    const prefix = basename(path, extname(path))
    const files = (await readdir(dir))
      .filter((name) => name.startsWith(`${prefix}-`) && name.endsWith('.bak'))
      .map((name) => join(dir, name))
    const withTimes = await Promise.all(
      files.map(async (file) => ({ file, time: (await stat(file)).mtimeMs }))
    )
    for (const entry of withTimes.sort((a, b) => b.time - a.time).slice(10))
      await unlink(entry.file)
    return target
  } catch {
    return undefined
  }
}

function backupPrefix(path: string): string {
  return basename(path, extname(path))
}

export async function listBackups(): Promise<BackupInfo[]> {
  const state = activeProject()
  if (!state) throw new Error('Nenhum projecto aberto.')
  const dir = backupDir()
  if (!existsSync(dir)) return []
  const prefix = `${backupPrefix(state.path)}-`
  const names = (await readdir(dir)).filter(
    (name) => name.startsWith(prefix) && name.endsWith('.bak')
  )
  const entries = await Promise.all(
    names.map(async (name) => {
      const path = join(dir, name)
      const info = await stat(path)
      return {
        path,
        fileName: name,
        createdAt: info.mtimeMs,
        size: info.size
      }
    })
  )
  return entries.sort((a, b) => b.createdAt - a.createdAt)
}

export async function restoreBackup(backupPath: string): Promise<OpenProjectResult> {
  const state = activeProject()
  if (!state) throw new Error('Nenhum projecto aberto.')
  const candidate = resolve(backupPath)
  if (dirname(candidate) !== resolve(backupDir())) {
    throw new Error('Cópia de segurança fora da pasta gerida pela aplicação.')
  }
  const name = basename(candidate)
  if (!name.startsWith(`${backupPrefix(state.path)}-`) || !name.endsWith('.bak')) {
    throw new Error('A cópia de segurança não pertence a este projecto.')
  }
  const info = await stat(candidate)
  if (!info.isFile() || info.size > MAX_PROJECT_BYTES) {
    throw new Error('Cópia de segurança inválida ou demasiado grande.')
  }
  const bytes = new Uint8Array(await readFile(candidate))
  await readVbaProject(bytes, state.fileName)

  const safety = await makeBackup(state.path)
  if (!safety) {
    throw new Error(
      'Não foi possível criar uma cópia de segurança do estado actual. Restauro cancelado; o ficheiro não foi alterado.'
    )
  }
  const tempPath = join(
    dirname(state.path),
    `.${basename(state.path)}.${process.pid}.${randomUUID().slice(0, 8)}.restore.tmp`
  )
  try {
    await writeFile(tempPath, bytes, { flag: 'wx' })
    await rename(tempPath, state.path)
  } catch (error) {
    await unlink(tempPath).catch(() => undefined)
    throw new Error(
      `Não foi possível restaurar a cópia. O ficheiro actual não foi alterado. ${
        error instanceof Error ? error.message : ''
      }`.trim()
    )
  }
  return loadProject(state.path)
}

function toModule(
  payload: SaveProjectRequest['modules'][number],
  state: OpenProjectState
): {
  module: VbaModule
  original?: VbaModule
  renamedFrom?: string
} {
  const original = state.read.project.modules.find(
    (module) =>
      module.id === payload.id ||
      (payload.renamedFrom && module.name.toLowerCase() === payload.renamedFrom.toLowerCase()) ||
      module.name.toLowerCase() === payload.name.toLowerCase()
  )
  const module: VbaModule = {
    id: payload.id,
    name: payload.name,
    streamName: payload.renamedFrom ? payload.name : (original?.streamName ?? payload.streamName),
    kind: payload.kind,
    content: payload.content,
    attributes: payload.attributes,
    codePage: state.read.project.codePage,
    sourceStreamPath: original?.sourceStreamPath,
    textOffset: original?.textOffset,
    isNew: !original
  }
  return { module, original, renamedFrom: payload.renamedFrom }
}

async function verifyWrite(
  bytes: Uint8Array,
  writes: ModuleWrite[],
  deleted: DeletedModulePayload[],
  path: string,
  state: OpenProjectState,
  ribbon?: SaveProjectRequest['ribbon']
): Promise<ReadResult> {
  const check = await readVbaProject(bytes, basename(path))
  if (check.project.codePage !== state.read.project.codePage) {
    throw new Error('Verificação pós-escrita falhou: a code page do projecto foi alterada.')
  }
  if (
    check.project.id !== state.read.project.id ||
    check.project.name !== state.read.project.name ||
    check.project.workbookName !== state.read.project.workbookName
  ) {
    throw new Error('Verificação pós-escrita falhou: a identidade do projecto foi alterada.')
  }

  const deletedNames = new Set<string>()
  for (const module of deleted) {
    const key = module.name.toLowerCase()
    deletedNames.add(key)
    if (module.streamName) deletedNames.add(module.streamName.toLowerCase())
    const found = check.project.modules.find(
      (item) =>
        item.name.toLowerCase() === key ||
        item.streamName.toLowerCase() === (module.streamName ?? '').toLowerCase()
    )
    if (found) {
      throw new Error(
        `Verificação pós-escrita falhou: o módulo "${module.name}" continua presente.`
      )
    }
  }

  const expected = new Map<string, string>()
  for (const module of state.read.project.modules) {
    const nameKey = module.name.toLowerCase()
    const streamKey = module.streamName.toLowerCase()
    if (!deletedNames.has(nameKey) && !deletedNames.has(streamKey)) {
      expected.set(nameKey, module.name)
    }
  }

  for (const write of writes) {
    if (write.renamedFrom) expected.delete(write.renamedFrom.toLowerCase())
    expected.set(write.module.name.toLowerCase(), write.module.name)
    const found = check.project.modules.find(
      (module) => module.name.toLowerCase() === write.module.name.toLowerCase()
    )
    if (!found) {
      throw new Error(
        `Verificação pós-escrita falhou: o módulo "${write.module.name}" não foi encontrado.`
      )
    }
    const expectedText = write.module.content.replace(/\r\n/g, '\n').replace(/\s+$/, '')
    const actualText = found.content.replace(/\r\n/g, '\n').replace(/\s+$/, '')
    if (expectedText !== actualText) {
      throw new Error(
        `Verificação pós-escrita falhou no módulo "${write.module.name}": o conteúdo gravado não corresponde ao editado.`
      )
    }
    if (write.renamedFrom && write.module.streamName !== found.streamName) {
      throw new Error(
        `Verificação pós-escrita falhou: o stream de "${write.module.name}" não foi renomeado.`
      )
    }
  }

  if (check.project.modules.length !== expected.size) {
    throw new Error(
      `Verificação pós-escrita falhou: esperados ${expected.size} módulos, encontrados ${check.project.modules.length}.`
    )
  }
  for (const [key, name] of expected) {
    if (!check.project.modules.some((module) => module.name.toLowerCase() === key)) {
      throw new Error(`Verificação pós-escrita falhou: o módulo "${name}" desapareceu.`)
    }
  }

  // Every module not explicitly edited must be byte-for-byte identical in text.
  const writtenOriginals = new Set(
    writes.filter((write) => write.original).map((write) => write.original!.name.toLowerCase())
  )
  for (const original of state.read.project.modules) {
    const key = original.name.toLowerCase()
    if (deletedNames.has(key) || writtenOriginals.has(key)) continue
    const copy = check.project.modules.find((module) => module.name.toLowerCase() === key)
    if (!copy || copy.content !== original.content) {
      throw new Error(
        `Verificação pós-escrita falhou: o módulo não editado "${original.name}" foi alterado.`
      )
    }
  }

  if (ribbon) {
    const written = check.project.ribbon
    if (!written) {
      throw new Error('Verificação pós-escrita falhou: o customUI.xml não foi encontrado.')
    }
    if (written.content.replace(/\r\n/g, '\n') !== ribbon.xml.replace(/\r\n/g, '\n')) {
      throw new Error('Verificação pós-escrita falhou: o customUI.xml gravado não corresponde.')
    }
    const expectedPath = ribbon.path ?? state.read.project.ribbon?.sourceStreamPath
    if (expectedPath && written.sourceStreamPath !== expectedPath) {
      throw new Error('Verificação pós-escrita falhou: o caminho do customUI.xml mudou.')
    }
  }
  return check
}

export async function saveProject(request: SaveProjectRequest): Promise<SaveProjectResult> {
  const state = activeProject()
  if (!state) throw new Error('Nenhum projecto aberto.')
  if (!request.saveAs && request.path && !samePath(request.path, state.path)) {
    throw new Error('Pedido de gravação recusado: o caminho não corresponde ao projecto activo.')
  }
  let targetPath = state.path
  if (request.saveAs) {
    const window = requireWindow()
    const options = {
      title: 'Guardar projecto como',
      defaultPath: targetPath || state.fileName,
      filters: PROJECT_FILTERS
    }
    const result = window
      ? await dialog.showSaveDialog(window, options)
      : await dialog.showSaveDialog(options)
    if (result.canceled || !result.filePath) throw new Error('Operação cancelada.')
    targetPath = result.filePath
    if (extname(targetPath).toLowerCase() !== extname(state.path).toLowerCase()) {
      throw new Error(
        'Guardar como só é permitido no mesmo formato Office. Converta o livro no Excel antes de o abrir aqui.'
      )
    }
  }

  validateSaveRequest(request, state)
  const writes: ModuleWrite[] = request.modules.map((payload) => toModule(payload, state))
  const deleted = request.deleted ?? []
  const deletedModules: VbaModule[] = deleted.map((payload) => {
    const original = state.read.project.modules.find(
      (module) =>
        module.id === payload.id || module.name.toLowerCase() === payload.name.toLowerCase()
    )
    return {
      id: payload.id,
      name: payload.name,
      streamName: original?.streamName ?? payload.streamName,
      kind: payload.kind,
      content: '',
      attributes: original?.attributes ?? [],
      codePage: state.read.project.codePage,
      sourceStreamPath: original?.sourceStreamPath ?? payload.sourceStreamPath,
      textOffset: original?.textOffset
    }
  })
  const started = performance.now()
  const result = await writeVbaProject(
    {
      container: state.container,
      package: state.rawFile,
      entryName: state.entryName,
      ribbon: request.ribbon
        ? {
            xml: request.ribbon.xml,
            path: request.ribbon.path ?? state.read.project.ribbon?.sourceStreamPath
          }
        : undefined
    },
    state.read.project,
    writes,
    deletedModules
  )
  const verified = await verifyWrite(
    result.bytes,
    writes,
    deleted,
    targetPath,
    state,
    request.ribbon
  )

  const backupPath = existsSync(targetPath) ? await makeBackup(targetPath) : undefined
  if (existsSync(targetPath) && !backupPath) {
    result.warnings.push('Não foi possível criar a cópia de segurança antes de gravar.')
  }

  const tempPath = join(
    dirname(targetPath),
    `.${basename(targetPath)}.${process.pid}.${randomUUID().slice(0, 8)}.tmp`
  )
  try {
    await writeFile(tempPath, result.bytes, { flag: 'wx' })
    await rename(tempPath, targetPath)
  } catch (error) {
    await unlink(tempPath).catch(() => undefined)
    throw new Error(
      `Não foi possível substituir "${basename(targetPath)}". O ficheiro original não foi alterado. ${
        error instanceof Error ? error.message : ''
      }`.trim()
    )
  }

  const savedState: OpenProjectState = {
    path: targetPath,
    fileName: basename(targetPath),
    rawFile: result.bytes,
    container: verified.vbaContainer,
    entryName: verified.zipEntryName ?? state.entryName,
    read: verified,
    openedAt: Date.now()
  }
  projects.set(targetPath, savedState)
  activePath = targetPath
  touchRecent(targetPath, savedState.fileName)

  return {
    path: targetPath,
    fileName: savedState.fileName,
    bytes: result.bytes.length,
    saveMs: Math.round((performance.now() - started) * 10) / 10,
    backupPath,
    warnings: result.warnings,
    project: verified.project
  }
}

export function closeProject(): void {
  if (activePath) projects.delete(activePath)
  activePath = null
}

export async function exportAddin(): Promise<ExportAddinResult | null> {
  const state = activeProject()
  if (!state) throw new Error('Nenhum projecto aberto.')
  if (extname(state.path).toLowerCase() !== '.xlsm') {
    throw new Error('A exportação .xlam só está disponível para livros .xlsm com macros.')
  }
  if (state.read.containerKind !== 'zip') {
    throw new Error('O ficheiro activo não é um pacote OOXML.')
  }

  const window = requireWindow()
  const base = basename(state.path, extname(state.path))
  const options = {
    title: 'Exportar suplemento (.xlam)',
    defaultPath: join(dirname(state.path), `${base}.xlam`),
    filters: [{ name: 'Suplemento do Excel', extensions: ['xlam'] }]
  }
  const result = window
    ? await dialog.showSaveDialog(window, options)
    : await dialog.showSaveDialog(options)
  if (result.canceled || !result.filePath) return null
  let targetPath = result.filePath
  if (extname(targetPath).toLowerCase() !== '.xlam') targetPath = `${targetPath}.xlam`

  let addin: Uint8Array
  try {
    addin = await convertPackageToAddin(state.rawFile)
  } catch (error) {
    if (error instanceof AddinConversionError) throw new Error(error.message)
    throw error
  }

  const tempPath = join(dirname(targetPath), `.${basename(targetPath)}.${randomUUID()}.tmp`)
  try {
    await writeFile(tempPath, addin)
    const written = new Uint8Array(await readFile(tempPath))
    if (!(await isAddinPackage(written))) {
      throw new Error('Verificação pós-exportação falhou: o ficheiro não é um .xlam válido.')
    }
    const reread = await readVbaProject(written, basename(targetPath))
    if (reread.project.modules.length !== state.read.project.modules.length) {
      throw new Error('Verificação pós-exportação falhou: o número de módulos mudou.')
    }
    await rename(tempPath, targetPath)
  } catch (error) {
    await unlink(tempPath).catch(() => undefined)
    throw error
  }
  return { path: targetPath, size: addin.length }
}

export async function importModules(): Promise<ImportModulesResult> {
  const window = requireWindow()
  const options = {
    title: 'Importar módulos VBA',
    filters: [{ name: 'Módulos VBA', extensions: ['bas', 'cls', 'frm'] }],
    properties: ['openFile' as const, 'multiSelections' as const]
  }
  const result = window
    ? await dialog.showOpenDialog(window, options)
    : await dialog.showOpenDialog(options)
  if (result.canceled) return { modules: [] }
  if (result.filePaths.length > MAX_IMPORT_FILES) {
    throw new Error(`Seleccione no máximo ${MAX_IMPORT_FILES} módulos por importação.`)
  }
  const modules: Array<ImportedModuleText & { fileName: string }> = []
  for (const path of result.filePaths) {
    const extension = extname(path).toLowerCase()
    if (!['.bas', '.cls', '.frm'].includes(extension)) {
      throw new Error(`"${basename(path)}": apenas .bas, .cls e .frm podem ser importados.`)
    }
    const info = await stat(path)
    if (!info.isFile() || info.size > MAX_IMPORT_BYTES) {
      throw new Error(`"${basename(path)}" excede o limite de 16 MB para importação.`)
    }
    const bytes = await readFile(path)
    let text = bytes.toString('utf8')
    if (text.includes('\uFFFD')) text = iconv.decode(bytes, 'windows-1252')
    modules.push({ ...parseImportedModule(basename(path), text), fileName: basename(path) })
  }
  return { modules }
}

export async function exportModule(request: ExportModuleRequest): Promise<string | null> {
  const window = requireWindow()
  const extension = extname(request.fileName).replace('.', '') || 'bas'
  const options = {
    title: request.title ?? 'Exportar módulo',
    defaultPath: request.fileName,
    filters: [{ name: request.filterName ?? 'Módulo VBA', extensions: [extension] }]
  }
  const result = window
    ? await dialog.showSaveDialog(window, options)
    : await dialog.showSaveDialog(options)
  if (result.canceled || !result.filePath) return null
  await writeFile(result.filePath, request.text.replace(/\r?\n/g, '\r\n'), 'utf8')
  return result.filePath
}

export async function exportAllModules(
  modules: Array<{ name: string; kind: VbaModule['kind']; content: string; attributes: string[] }>
): Promise<{ directory: string; count: number } | null> {
  const window = requireWindow()
  const options = {
    title: 'Exportar todos os módulos para uma pasta',
    properties: ['openDirectory' as const, 'createDirectory' as const]
  }
  const result = window
    ? await dialog.showOpenDialog(window, options)
    : await dialog.showOpenDialog(options)
  if (result.canceled || result.filePaths.length === 0) return null
  const directory = result.filePaths[0]
  if (modules.length > MAX_MODULES) throw new Error('Demasiados módulos para exportar.')
  let count = 0
  const used = new Set<string>()
  for (const payload of modules) {
    if (!payload.name || payload.name.length > 31 || hasInvalidNameCharacters(payload.name)) {
      throw new Error(`Nome de módulo inválido para exportação: "${payload.name}".`)
    }
    const safeName = basename(payload.name)
      .replace(/[<>:"|?*]/g, '_')
      .trim()
    if (!safeName || safeName === '.' || safeName === '..') {
      throw new Error(`Nome de módulo inválido para exportação: "${payload.name}".`)
    }
    const module: VbaModule = {
      id: `export:${safeName}`,
      name: safeName,
      streamName: safeName,
      kind: payload.kind,
      content: payload.content,
      attributes: payload.attributes,
      codePage: 1252
    }
    const baseName = moduleFileName(module)
    let fileName = baseName
    let suffix = 2
    while (used.has(fileName.toLowerCase())) {
      const extension = extname(baseName)
      fileName = `${basename(baseName, extension)}-${suffix}${extension}`
      suffix++
    }
    used.add(fileName.toLowerCase())
    await writeFile(join(directory, fileName), exportModuleText(module), 'utf8')
    count++
  }
  return { directory, count }
}

export function currentProjectInfo(): { path: string; modules: number } | null {
  const state = activeProject()
  if (!state) return null
  return { path: state.path, modules: state.read.project.modules.length }
}

/** Abre o ficheiro activo com a aplicação associada (Excel no Windows). */
export async function openProjectInExcel(): Promise<void> {
  const state = activeProject()
  if (!state) throw new Error('Nenhum projecto aberto.')
  if (process.platform !== 'win32') {
    throw new Error('Abrir no Excel está disponível apenas no Windows.')
  }
  const result = await shell.openPath(state.path)
  if (result) throw new Error(result)
}
