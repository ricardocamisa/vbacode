/**
 * Pesquisa local no projecto: módulos, símbolos e linhas de código.
 * É deliberadamente offline e determinística; não usa índice persistente.
 */

import { parseModule } from './parser'

export type ProjectSearchKind = 'module' | 'symbol' | 'text'

export interface ProjectSearchSource {
  id: string
  name: string
  content: string
}

export interface ProjectSearchHit {
  moduleId: string
  moduleName: string
  kind: ProjectSearchKind
  title: string
  detail: string
  line: number
  column: number
}

const MODE_SYMBOL = '@'
const MODE_TEXT = '#'
const MAX_LINE_LENGTH = 150
const astCache = new Map<string, ReturnType<typeof parseModule>>()

function astForSearch(content: string): ReturnType<typeof parseModule> {
  const cached = astCache.get(content)
  if (cached) return cached
  const ast = parseModule(content)
  astCache.set(content, ast)
  if (astCache.size > 18) {
    const first = astCache.keys().next().value
    if (first !== undefined) astCache.delete(first)
  }
  return ast
}

function lineText(content: string, line: number): string {
  return content.split(/\r?\n/)[line - 1]?.trim() ?? ''
}

function clip(value: string): string {
  const trimmed = value.trim()
  return trimmed.length > MAX_LINE_LENGTH ? `${trimmed.slice(0, MAX_LINE_LENGTH - 1)}…` : trimmed
}

/**
 * @param query Texto livre. Prefixos opcionais: `@` só símbolos, `#` só linhas.
 */
export function searchProject(
  modules: ProjectSearchSource[],
  query: string,
  limit = 60
): ProjectSearchHit[] {
  const raw = query.trim()
  const mode = raw.startsWith(MODE_SYMBOL) ? 'symbol' : raw.startsWith(MODE_TEXT) ? 'text' : 'all'
  const needle = (mode === 'all' ? raw : raw.slice(1)).trim().toLowerCase()
  const hits: ProjectSearchHit[] = []

  const push = (hit: ProjectSearchHit): void => {
    if (hits.length >= limit) return
    const duplicate = hits.some(
      (candidate) =>
        candidate.moduleId === hit.moduleId &&
        candidate.line === hit.line &&
        candidate.column === hit.column &&
        candidate.kind === hit.kind
    )
    if (!duplicate) hits.push(hit)
  }

  if (mode === 'all' || mode === 'text') {
    for (const module of modules) {
      const nameMatches = !needle || module.name.toLowerCase().includes(needle)
      if (nameMatches && mode === 'all') {
        push({
          moduleId: module.id,
          moduleName: module.name,
          kind: 'module',
          title: module.name,
          detail: `Módulo · ${module.content.split(/\r?\n/).length} linhas`,
          line: 1,
          column: 1
        })
      }
      if (!needle) continue
      const lines = module.content.split(/\r?\n/)
      for (let index = 0; index < lines.length && hits.length < limit; index++) {
        const text = lines[index]
        if (!text || /^\s*Attribute\s/i.test(text)) continue
        const match = text.toLowerCase().indexOf(needle)
        if (match < 0) continue
        push({
          moduleId: module.id,
          moduleName: module.name,
          kind: 'text',
          title: clip(text),
          detail: `${module.name}:${index + 1}`,
          line: index + 1,
          column: match + 1
        })
      }
    }
  }

  if (mode === 'symbol' || (mode === 'all' && Boolean(needle))) {
    for (const module of modules) {
      const ast = astForSearch(module.content)
      for (const procedure of ast.procedures) {
        if (needle && !procedure.name.toLowerCase().includes(needle)) continue
        push({
          moduleId: module.id,
          moduleName: module.name,
          kind: 'symbol',
          title: procedure.name,
          detail: `${procedure.kind === 'function' ? 'Function' : procedure.kind === 'property' ? 'Property' : 'Sub'} · ${module.name}`,
          line: procedure.selectionRange.start.line,
          column: procedure.selectionRange.start.column
        })
      }
      for (const symbol of ast.symbols) {
        if (symbol.scope !== 'module' || symbol.kind === 'procedure' || symbol.kind === 'function')
          continue
        if (needle && !symbol.name.toLowerCase().includes(needle)) continue
        push({
          moduleId: module.id,
          moduleName: module.name,
          kind: 'symbol',
          title: symbol.name,
          detail: `${symbol.kind} · ${module.name}`,
          line: symbol.selectionRange.start.line,
          column: symbol.selectionRange.start.column
        })
      }
    }
  }

  const rank: Record<ProjectSearchKind, number> = { module: 0, symbol: 1, text: 2 }
  return hits.sort(
    (a, b) =>
      rank[a.kind] - rank[b.kind] ||
      a.moduleName.localeCompare(b.moduleName) ||
      a.line - b.line ||
      a.title.localeCompare(b.title)
  )
}

export function searchLinePreview(module: ProjectSearchSource, line: number): string {
  return clip(lineText(module.content, line))
}
