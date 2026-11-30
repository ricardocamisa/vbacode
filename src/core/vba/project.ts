/**
 * Project-level operations that do not need I/O: module creation, renaming,
 * import/export text conversion and name validation.
 */

import {
  type ModuleKind,
  type VbaModule,
  type VbaProject,
  MODULE_EXTENSION,
  moduleId,
  isValidModuleName
} from './model'

export class ModuleNameError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ModuleNameError'
  }
}

export function defaultAttributes(name: string, kind: ModuleKind): string[] {
  const lines = [`Attribute VB_Name = "${name}"`]
  if (kind === 'class') {
    lines.push(
      'Attribute VB_GlobalNameSpace = False',
      'Attribute VB_Creatable = False',
      'Attribute VB_PredeclaredId = False',
      'Attribute VB_Exposed = False'
    )
  }
  if (kind === 'form') {
    lines.push(
      'Attribute VB_GlobalNameSpace = False',
      'Attribute VB_Creatable = False',
      'Attribute VB_PredeclaredId = True',
      'Attribute VB_Exposed = False',
      'Attribute VB_Customizable = True'
    )
  }
  return lines
}

export function ensureUniqueName(project: VbaProject, desired: string, ignoreId?: string): string {
  const base = desired.replace(/[^A-Za-z0-9_]/g, '') || 'Modulo'
  const existing = new Set(
    project.modules
      .filter((module) => module.id !== ignoreId)
      .map((module) => module.name.toLowerCase())
  )
  if (!existing.has(base.toLowerCase()) && isValidModuleName(base)) return base
  let index = 1
  while (index < 1000) {
    const candidate = `${base}${index}`
    if (!existing.has(candidate.toLowerCase()) && isValidModuleName(candidate)) return candidate
    index++
  }
  throw new ModuleNameError('Não foi possível gerar um nome único para o módulo.')
}

export function validateModuleName(
  project: VbaProject,
  name: string,
  ignoreId?: string
): string | null {
  const trimmed = name.trim()
  if (!trimmed) return 'O nome do módulo não pode estar vazio.'
  if (!isValidModuleName(trimmed)) {
    return 'Nome inválido. Use letras, dígitos e underscores, começando por letra, com até 31 caracteres.'
  }
  const clash = project.modules.find(
    (module) => module.id !== ignoreId && module.name.toLowerCase() === trimmed.toLowerCase()
  )
  if (clash) return `Já existe um módulo com o nome "${clash.name}".`
  return null
}

export function createModule(
  project: VbaProject,
  kind: ModuleKind,
  desiredName?: string
): VbaModule {
  if (kind === 'document' || kind === 'ribbon') {
    throw new ModuleNameError(
      'Módulos de documento e ribbon são gerados pelo Office e não podem ser criados aqui.'
    )
  }
  const name = ensureUniqueName(
    project,
    desiredName ?? (kind === 'class' ? 'Classe' : kind === 'form' ? 'Formulario' : 'Modulo')
  )
  return {
    id: moduleId(kind, name),
    name,
    streamName: name,
    kind,
    content:
      kind === 'module'
        ? 'Option Explicit\n\n'
        : kind === 'class'
          ? 'Option Explicit\n\n'
          : 'Option Explicit\n\n',
    attributes: defaultAttributes(name, kind),
    codePage: project.codePage,
    isNew: true
  }
}

export function renameModule(module: VbaModule, newName: string): VbaModule {
  return {
    ...module,
    name: newName,
    streamName: newName,
    id: moduleId(module.kind, newName),
    attributes: module.attributes.map((line) =>
      /^\s*Attribute\s+VB_Name\s*=/i.test(line) ? `Attribute VB_Name = "${newName}"` : line
    )
  }
}

export function cloneAsNew(module: VbaModule, newName: string): VbaModule {
  return {
    ...module,
    id: moduleId(module.kind, newName),
    name: newName,
    streamName: newName,
    attributes: module.attributes.map((line) =>
      /^\s*Attribute\s+VB_Name\s*=/i.test(line) ? `Attribute VB_Name = "${newName}"` : line
    ),
    isNew: true,
    sourceStreamPath: undefined,
    textOffset: undefined
  }
}

export interface ImportedModuleText {
  name: string
  kind: ModuleKind
  attributes: string[]
  content: string
  warnings: string[]
}

const ATTRIBUTE_LINE = /^\s*Attribute\s+VB_[A-Za-z]+\s*=.*$/i

export function parseImportedModule(fileName: string, text: string): ImportedModuleText {
  const warnings: string[] = []
  const extension = (fileName.split('.').pop() ?? '').toLowerCase()
  const kind: ModuleKind = extension === 'cls' ? 'class' : extension === 'frm' ? 'form' : 'module'
  if (extension === 'frm') {
    warnings.push(
      'Formulários importados como texto ficam sem designer (.frx). O código é importado, mas os controlos terão de ser recriados no editor do VBA.'
    )
  }
  if (!['bas', 'cls', 'frm'].includes(extension)) {
    warnings.push(
      `Extensão ".${extension}" desconhecida; o módulo será importado como módulo padrão.`
    )
  }

  const normalized = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n')
  const lines = normalized.split('\n')
  const attributes: string[] = []
  let index = 0
  while (index < lines.length && ATTRIBUTE_LINE.test(lines[index])) {
    attributes.push(lines[index].trim())
    index++
  }
  if (index < lines.length && lines[index].trim() === '') index++

  let name = fileName.replace(/\.[^.]+$/, '').replace(/[^A-Za-z0-9_]/g, '_')
  if (!/^[A-Za-z]/.test(name)) name = `Modulo_${name}`
  const nameAttribute = attributes.find((line) => /Attribute\s+VB_Name/i.test(line))
  const match = nameAttribute ? /"([^"]+)"/.exec(nameAttribute) : null
  if (match) name = match[1]
  else warnings.push('O ficheiro não contém "Attribute VB_Name"; foi usado o nome do ficheiro.')

  return {
    name,
    kind,
    attributes: attributes.length > 0 ? attributes : defaultAttributes(name, kind),
    content: `${lines.slice(index).join('\n').replace(/\n+$/, '')}\n`,
    warnings
  }
}

export function exportModuleText(module: VbaModule): string {
  const attributes =
    module.attributes.length > 0 ? module.attributes : defaultAttributes(module.name, module.kind)
  const code = module.content.replace(/\r\n/g, '\n').replace(/\n/g, '\r\n').replace(/\r\n$/, '')
  return `${attributes.join('\r\n')}\r\n${code}\r\n`
}

export function moduleFileName(module: VbaModule): string {
  return `${module.name}${MODULE_EXTENSION[module.kind]}`
}
