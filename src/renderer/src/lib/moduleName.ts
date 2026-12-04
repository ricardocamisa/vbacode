import type { ModuleKind } from '../../../core/vba/model'

export const MODULE_EXTENSION: Record<ModuleKind, string> = {
  document: 'sheet',
  form: 'frm',
  class: 'cls',
  module: 'bas',
  ribbon: 'xml'
}

export function moduleDisplayName(module: { name: string; kind: ModuleKind }): string {
  const extension = MODULE_EXTENSION[module.kind]
  return module.name.toLowerCase().endsWith(`.${extension}`)
    ? module.name
    : `${module.name}.${extension}`
}
