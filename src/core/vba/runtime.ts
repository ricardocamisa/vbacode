/** Macros that can be invoked from outside VBA with `Application.Run`. */

import type { VbaProject } from './model'

export interface RunnableMacro {
  /** Unqualified name used to run a unique macro. */
  name: string
  /** Standard module that owns it. */
  module: string
  /** `Module.Macro`, the safest identifier across projects. */
  qualified: string
  signature: string
}

const PROCEDURE =
  /^(?:(Public|Private|Friend)\s+)?(?:Static\s+)?(Sub|Function)\s+([A-Za-z][A-Za-z0-9_]{0,255})\s*(?:\(([^)]*)\))?\s*$/i

/**
 * Lists public, argument-less procedures from standard and document modules.
 * Private procedures, class members and UserForm handlers cannot be invoked
 * through `Application.Run` from another process, so they are excluded.
 */
export function listRunnableMacros(project: VbaProject): RunnableMacro[] {
  const result: RunnableMacro[] = []
  for (const module of project.modules) {
    if (module.kind !== 'module' && module.kind !== 'document') continue
    for (const rawLine of module.content.split(/\r?\n/)) {
      const line = rawLine.replace(/'[\s\S]*$/, '').trim()
      const match = PROCEDURE.exec(line)
      if (!match) continue
      const [, visibility, kind, name, args] = match
      if (visibility && visibility.toLowerCase() !== 'public') continue
      const parameterList = (args ?? '').trim()
      if (parameterList.length > 0 && parameterList !== '_') continue
      result.push({
        name,
        module: module.name,
        qualified: `${module.name}.${name}`,
        signature: `${kind} ${name}()`
      })
    }
  }
  return result.sort((a, b) => a.module.localeCompare(b.module) || a.name.localeCompare(b.name))
}
