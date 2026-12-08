/** Declarative VBACODE extensions: install, list, enable, remove. */

import { app, dialog, type BrowserWindow } from 'electron'
import { cp, mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises'
import { existsSync, readFileSync } from 'node:fs'
import { basename, join, resolve } from 'node:path'
import type {
  ExtensionAction,
  ExtensionCommand,
  ExtensionSnippet,
  ExtensionTemplate,
  InstalledExtension,
  InstallExtensionResult,
  VbaExtensionManifest
} from '../../shared/api'

const MANIFEST_NAME = 'vbacode-extension.json'
const ID_PATTERN = /^[a-z0-9][a-z0-9._-]{2,63}$/i
const MAX_EXTENSION_BYTES = 10 * 1024 * 1024
const MAX_FILES = 200
const MAX_DEPTH = 5

interface ExtensionState {
  [id: string]: boolean
}

function extensionRoot(): string {
  return join(app.getPath('userData'), 'extensions')
}

function statePath(): string {
  return join(extensionRoot(), 'state.json')
}

function readState(): ExtensionState {
  try {
    if (!existsSync(statePath())) return {}
    return JSON.parse(readFileSync(statePath(), 'utf8')) as ExtensionState
  } catch {
    return {}
  }
}

async function writeState(state: ExtensionState): Promise<void> {
  await mkdir(extensionRoot(), { recursive: true })
  await writeFile(statePath(), JSON.stringify(state, null, 2), 'utf8')
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function assertString(value: unknown, field: string, max = 240): string {
  if (typeof value !== 'string' || value.trim().length === 0 || value.length > max) {
    throw new Error(`Campo de extensão inválido: ${field}.`)
  }
  return value
}

function validateAction(value: unknown): ExtensionAction {
  if (!isRecord(value) || typeof value.type !== 'string') {
    throw new Error('Acção de extensão inválida.')
  }
  if (value.type === 'insertText') {
    return { type: 'insertText', text: assertString(value.text, 'action.text', 20000) }
  }
  if (value.type === 'createModule') {
    return {
      type: 'createModule',
      name: assertString(value.name, 'action.name', 31),
      kind: value.kind === 'class' ? 'class' : 'module',
      code: assertString(value.code, 'action.code', 100000)
    }
  }
  if (value.type === 'runMacro') {
    return { type: 'runMacro', macro: assertString(value.macro, 'action.macro', 128) }
  }
  throw new Error(`Tipo de acção não suportado: ${value.type}.`)
}

function validateCommands(value: unknown): ExtensionCommand[] {
  if (value === undefined) return []
  if (!Array.isArray(value) || value.length > 64) throw new Error('Lista de comandos inválida.')
  return value.map((item, index) => {
    if (!isRecord(item)) throw new Error(`Comando #${index + 1} inválido.`)
    return {
      id: assertString(item.id, `commands[${index}].id`, 80),
      title: assertString(item.title, `commands[${index}].title`, 80),
      description:
        typeof item.description === 'string' && item.description.length <= 240
          ? item.description
          : undefined,
      action: validateAction(item.action)
    }
  })
}

function validateSnippets(value: unknown): ExtensionSnippet[] {
  if (value === undefined) return []
  if (!Array.isArray(value) || value.length > 64) throw new Error('Lista de snippets inválida.')
  return value.map((item, index) => {
    if (!isRecord(item)) throw new Error(`Snippet #${index + 1} inválido.`)
    return {
      id: assertString(item.id, `snippets[${index}].id`, 80),
      name: assertString(item.name, `snippets[${index}].name`, 80),
      description:
        typeof item.description === 'string' && item.description.length <= 240
          ? item.description
          : undefined,
      code: assertString(item.code, `snippets[${index}].code`, 100000)
    }
  })
}

function validateTemplates(value: unknown): ExtensionTemplate[] {
  if (value === undefined) return []
  if (!Array.isArray(value) || value.length > 64) throw new Error('Lista de templates inválida.')
  return value.map((item, index) => {
    if (!isRecord(item)) throw new Error(`Template #${index + 1} inválido.`)
    return {
      id: assertString(item.id, `templates[${index}].id`, 80),
      title: assertString(item.title, `templates[${index}].title`, 80),
      kind: item.kind === 'class' ? 'class' : 'module',
      code: assertString(item.code, `templates[${index}].code`, 100000),
      suggestedName:
        typeof item.suggestedName === 'string' && item.suggestedName.length <= 31
          ? item.suggestedName
          : undefined
    }
  })
}

function validateManifest(raw: unknown): VbaExtensionManifest {
  if (!isRecord(raw)) throw new Error('Manifesto de extensão inválido.')
  if (typeof raw.id !== 'string' || !ID_PATTERN.test(raw.id)) {
    throw new Error('O id da extensão deve ter 3–64 caracteres alfanuméricos, ponto, hífen ou _.')
  }
  if (raw.apiVersion !== undefined && raw.apiVersion !== '1') {
    throw new Error('apiVersion não suportada; esta versão aceita apenas apiVersion "1".')
  }
  const contributes = isRecord(raw.contributes) ? raw.contributes : {}
  return {
    id: raw.id.toLowerCase(),
    name: assertString(raw.name, 'name', 80),
    version: assertString(raw.version, 'version', 32),
    publisher:
      typeof raw.publisher === 'string' && raw.publisher.length <= 80 ? raw.publisher : undefined,
    description:
      typeof raw.description === 'string' && raw.description.length <= 240
        ? raw.description
        : undefined,
    apiVersion: '1',
    contributes: {
      commands: validateCommands(contributes.commands),
      snippets: validateSnippets(contributes.snippets),
      templates: validateTemplates(contributes.templates)
    }
  }
}

async function folderMetrics(path: string): Promise<{ files: number; bytes: number }> {
  let files = 0
  let bytes = 0
  const walk = async (directory: string, depth: number): Promise<void> => {
    if (depth > MAX_DEPTH) throw new Error('A extensão excede a profundidade máxima de pastas.')
    const entries = await readdir(directory, { withFileTypes: true })
    for (const entry of entries) {
      if (entry.isSymbolicLink()) throw new Error('A extensão não pode conter links simbólicos.')
      const absolute = resolve(directory, entry.name)
      if (entry.isDirectory()) {
        if (['node_modules', '.git', 'dist', 'out'].includes(entry.name.toLowerCase())) continue
        await walk(absolute, depth + 1)
      } else if (entry.isFile()) {
        files += 1
        bytes += (await stat(absolute)).size
        if (files > MAX_FILES) throw new Error(`A extensão excede ${MAX_FILES} ficheiros.`)
        if (bytes > MAX_EXTENSION_BYTES) throw new Error('A extensão excede 10 MB.')
      }
    }
  }
  await walk(path, 0)
  return { files, bytes }
}

function extensionFromManifest(
  manifest: VbaExtensionManifest,
  path: string,
  enabled: boolean,
  installedAt: number
): InstalledExtension {
  return { manifest, path, enabled, installedAt }
}

export async function listExtensions(): Promise<InstalledExtension[]> {
  await mkdir(extensionRoot(), { recursive: true })
  const state = readState()
  const entries = await readdir(extensionRoot(), { withFileTypes: true })
  const output: InstalledExtension[] = []
  for (const entry of entries) {
    if (!entry.isDirectory()) continue
    const directory = join(extensionRoot(), entry.name)
    try {
      const raw = JSON.parse(await readFile(join(directory, MANIFEST_NAME), 'utf8')) as unknown
      const manifest = validateManifest(raw)
      const info = await stat(directory)
      output.push(
        extensionFromManifest(manifest, directory, state[manifest.id] ?? true, info.birthtimeMs)
      )
    } catch {
      // A broken extension must not take down the whole list.
    }
  }
  return output.sort((a, b) => a.manifest.name.localeCompare(b.manifest.name))
}

export async function installExtensionFolder(
  win: BrowserWindow | null
): Promise<InstallExtensionResult | null> {
  const result = win
    ? await dialog.showOpenDialog(win, {
        title: 'Install VBACODE extension',
        properties: ['openDirectory']
      })
    : await dialog.showOpenDialog({
        title: 'Install VBACODE extension',
        properties: ['openDirectory']
      })
  if (result.canceled || result.filePaths.length === 0) return null
  const source = resolve(result.filePaths[0])
  const manifestPath = join(source, MANIFEST_NAME)
  if (!existsSync(manifestPath)) {
    throw new Error(`A extensão não contém ${MANIFEST_NAME}.`)
  }
  const raw = JSON.parse(await readFile(manifestPath, 'utf8')) as unknown
  const manifest = validateManifest(raw)
  const metrics = await folderMetrics(source)
  if (metrics.files === 0) throw new Error('A extensão está vazia.')

  const target = join(extensionRoot(), manifest.id)
  if (existsSync(target)) {
    const confirmation = win
      ? await dialog.showMessageBox(win, {
          type: 'question',
          buttons: ['Replace', 'Cancel'],
          defaultId: 1,
          cancelId: 1,
          title: 'Replace extension?',
          message: `A extensão "${manifest.name}" já está instalada. Substituir?`
        })
      : { response: 0 }
    if (confirmation.response !== 0) return null
    await rm(target, { recursive: true, force: true })
  }

  await mkdir(extensionRoot(), { recursive: true })
  await cp(source, target, {
    recursive: true,
    filter: (path) =>
      !['node_modules', '.git', 'dist', 'out'].includes(basename(path).toLowerCase())
  })
  const state = readState()
  state[manifest.id] = true
  await writeState(state)
  const info = await stat(target)
  return {
    extension: extensionFromManifest(manifest, target, true, info.birthtimeMs),
    warnings: [
      'Declarative extension API v1: commands, snippets and templates are supported; arbitrary JavaScript execution is not enabled.'
    ]
  }
}

export async function setExtensionEnabled(id: string, enabled: boolean): Promise<void> {
  const installed = await listExtensions()
  const extension = installed.find((item) => item.manifest.id === id)
  if (!extension) throw new Error('Extensão não encontrada.')
  const state = readState()
  state[id] = enabled
  await writeState(state)
}

export async function removeExtension(id: string): Promise<void> {
  const installed = await listExtensions()
  const extension = installed.find((item) => item.manifest.id === id)
  if (!extension) throw new Error('Extensão não encontrada.')
  await rm(extension.path, { recursive: true, force: true })
  const state = readState()
  delete state[id]
  await writeState(state)
}
