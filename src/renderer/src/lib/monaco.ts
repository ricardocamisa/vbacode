/**
 * Monaco integration: VBA language, themes and language services.
 * Everything is local: no language server and no mandatory network. AI is
 * opt-in and only adds inline suggestions when a provider key is configured.
 */

import './monacoContributions'
import * as monaco from 'monaco-editor/esm/vs/editor/editor.api.js'
import EditorWorker from 'monaco-editor/esm/vs/editor/editor.worker?worker'
import { loader } from '@monaco-editor/react'
import { VBA_KEYWORDS } from '../../../core/vba/analysis/lexer'
import {
  analyzeModule,
  foldingRanges,
  getCompletions,
  hoverFor,
  outlineSymbols,
  signatureContext
} from '../../../core/vba/analysis/analyzer'
import { formatModule, formatRange } from '../../../core/vba/analysis/formatter'
import { localInlineSuggestion } from '../../../core/vba/analysis/inline'
import { parseModule, wordAt, positionAt, type ModuleAst } from '../../../core/vba/analysis/parser'
import { VBA_FUNCTIONS, VBA_TYPE_NAMES } from '../../../core/vba/analysis/builtins'
import { MODULE_KIND_LABEL, type ModuleKind } from '../../../core/vba/model'

export const VBA_LANGUAGE_ID = 'vba'

const workerScope = self as unknown as { MonacoEnvironment?: { getWorker: () => Worker } }
workerScope.MonacoEnvironment = {
  getWorker: () => new EditorWorker()
}
loader.config({ monaco })

const KEYWORD_PATTERN = Array.from(VBA_KEYWORDS as Set<string>)
  .sort((a: string, b: string) => b.length - a.length)
  .join('|')

const TYPE_PATTERN = Array.from(VBA_TYPE_NAMES as Set<string>)
  .filter((name: string) => !name.includes('.'))
  .sort((a: string, b: string) => b.length - a.length)
  .join('|')

const FUNCTION_PATTERN = VBA_FUNCTIONS.map((item) => item.name)
  .sort((a: string, b: string) => b.length - a.length)
  .join('|')

monaco.languages.register({ id: VBA_LANGUAGE_ID })

monaco.languages.setLanguageConfiguration(VBA_LANGUAGE_ID, {
  comments: { lineComment: "'" },
  brackets: [
    ['(', ')'],
    ['[', ']']
  ],
  autoClosingPairs: [
    { open: '(', close: ')' },
    { open: '"', close: '"' },
    { open: '[', close: ']' }
  ],
  surroundingPairs: [
    { open: '(', close: ')' },
    { open: '"', close: '"' },
    { open: '[', close: ']' }
  ],
  wordPattern: /(-?\d*\.\d\w*)|([A-Za-z_]\w*)/g,
  indentationRules: {
    increaseIndentPattern:
      /^\s*(Public\s+|Private\s+|Friend\s+)?(Sub|Function|Property\s+(Get|Let|Set)|If\b.*\bThen\s*$|For\b|Do\b|With\b|Select\s+Case|Type\b|Enum\b|While\b)/i,
    decreaseIndentPattern:
      /^\s*(End\s+(Sub|Function|Property|If|With|Select|Type|Enum)|Next\b|Loop\b|Wend\b|Else\b|ElseIf\b|Case\b)/i
  },
  onEnterRules: [
    {
      beforeText:
        /^\s*(Public\s+|Private\s+|Friend\s+)?(Sub|Function|Property\s+(Get|Let|Set))\b.*$/i,
      afterText: /^\s*End\s+(Sub|Function|Property)\b/i,
      action: { indentAction: monaco.languages.IndentAction.IndentOutdent }
    },
    {
      beforeText: /^\s*(If\b.*\bThen|For\b.*|Do\b|With\b|Select\s+Case\b.*)\s*$/i,
      afterText: /^\s*(End\s+(If|With|Select)|Next\b|Loop\b)/i,
      action: { indentAction: monaco.languages.IndentAction.IndentOutdent }
    }
  ]
})

monaco.languages.setMonarchTokensProvider(VBA_LANGUAGE_ID, {
  ignoreCase: true,
  defaultToken: '',
  tokenPostfix: '.vba',
  keywords: Array.from(VBA_KEYWORDS as Set<string>),
  typeKeywords: Array.from(VBA_TYPE_NAMES as Set<string>),
  builtinFunctions: VBA_FUNCTIONS.map((item) => item.name),
  operators: ['&', '*', '+', '-', '/', '\\', '^', '=', '<', '>', ':=', '<>', '<=', '>='],
  symbols: /[=><!~?:&|+\-*/\\^%]+/,
  tokenizer: {
    root: [
      [/^\s*Rem\b.*$/i, 'comment'],
      [/'/, 'comment', '@comment'],
      [/#[^#\n]*#/, 'number.date'],
      [/"[^"\n]*"?/, 'string'],
      [/&[Hh][0-9A-Fa-f]+&?/, 'number.hex'],
      [/\d+(\.\d+)?([eE][+-]?\d+)?[%&!#@]?/, 'number'],
      [new RegExp(`\\b(?:${KEYWORD_PATTERN})\\b`), 'keyword'],
      [new RegExp(`\\b(?:${TYPE_PATTERN})\\b`), 'type'],
      [new RegExp(`\\b(?:${FUNCTION_PATTERN})\\b`), 'predefined'],
      [/[A-Za-z_]\w*/, 'identifier'],
      [/[()[\],.;]/, 'delimiter'],
      [/@symbols/, 'operator'],
      [/\s+/, 'white']
    ],
    comment: [
      [/[^'\n]+/, 'comment'],
      [/'/, 'comment', '@pop'],
      [/\n/, 'comment', '@pop']
    ]
  }
})

monaco.editor.defineTheme('vba-dark', {
  base: 'vs-dark',
  inherit: true,
  rules: [
    { token: 'comment', foreground: '6A9955' },
    { token: 'keyword', foreground: '569CD6' },
    { token: 'type', foreground: '4EC9B0' },
    { token: 'predefined', foreground: 'DCDCAA' },
    { token: 'string', foreground: 'CE9178' },
    { token: 'number', foreground: 'B5CEA8' },
    { token: 'number.hex', foreground: 'B5CEA8' },
    { token: 'number.date', foreground: 'B5CEA8' },
    { token: 'operator', foreground: 'D4D4D4' },
    { token: 'identifier', foreground: 'D4D4D4' }
  ],
  colors: {
    'editor.background': '#1E1E1E',
    'editor.foreground': '#D4D4D4',
    'editorLineNumber.foreground': '#858585',
    'editorLineNumber.activeForeground': '#C6C6C6',
    'editor.selectionBackground': '#264F78',
    'editor.inactiveSelectionBackground': '#3A3D41',
    'editorCursor.foreground': '#AEAFAD',
    'editor.lineHighlightBackground': '#232323',
    'editorIndentGuide.background1': '#404040',
    'editorIndentGuide.activeBackground1': '#707070',
    'editorWidget.background': '#252526',
    'editorWidget.border': '#454545',
    'editorSuggestWidget.selectedBackground': '#04395E',
    'editorGhostText.foreground': '#8B949E',
    'editorGhostText.border': '#34C78D55',
    'editorBracketMatch.background': '#0064001A',
    'editorBracketMatch.border': '#888888',
    'minimap.background': '#1E1E1E'
  }
})

monaco.editor.defineTheme('vba-light', {
  base: 'vs',
  inherit: true,
  rules: [
    { token: 'comment', foreground: '008000' },
    { token: 'keyword', foreground: '0000FF' },
    { token: 'type', foreground: '267F99' },
    { token: 'predefined', foreground: '795E26' },
    { token: 'string', foreground: 'A31515' },
    { token: 'number', foreground: '098658' }
  ],
  colors: {
    'editor.background': '#FFFFFF',
    'editor.foreground': '#3B3B3B',
    'editorLineNumber.foreground': '#237893',
    'editorLineNumber.activeForeground': '#0B216F',
    'editor.lineHighlightBackground': '#F3F3F3',
    'editor.selectionBackground': '#ADD6FF',
    'editorCursor.foreground': '#000000',
    'editorGhostText.foreground': '#6E7781',
    'editorGhostText.border': '#1F883D55'
  }
})

export function applyMonacoTheme(theme: 'dark' | 'light'): void {
  monaco.editor.setTheme(theme === 'dark' ? 'vba-dark' : 'vba-light')
}

export interface ModuleContextEntry {
  id: string
  name: string
  content: string
  kind: ModuleKind
}

let moduleContext: ModuleContextEntry[] = []
interface ProjectSymbol {
  label: string
  kind: 'procedure' | 'function' | 'class' | 'type' | 'enum' | 'constant' | 'variable'
  detail?: string
}

let projectSymbolCache: ProjectSymbol[] | null = null
const moduleSymbolCache = new Map<string, { content: string; symbols: ProjectSymbol[] }>()

export function setModuleContext(entries: ModuleContextEntry[]): void {
  moduleContext = entries
  projectSymbolCache = null
  const live = new Set(entries.map((entry) => entry.id))
  for (const id of moduleSymbolCache.keys()) {
    if (!live.has(id)) moduleSymbolCache.delete(id)
  }
}

export function moduleUri(id: string): monaco.Uri {
  return monaco.Uri.parse(`inmemory://vba/${encodeURIComponent(id)}`)
}

const modelAstCache = new Map<string, { version: number; ast: ModuleAst }>()
const contentAstCache = new Map<string, ModuleAst>()
const MODULE_KIND_BADGE: Record<ModuleKind, string> = MODULE_KIND_LABEL

function astForModel(model: monaco.editor.ITextModel): ModuleAst {
  const cached = modelAstCache.get(model.uri.toString())
  if (cached && cached.version === model.getVersionId()) return cached.ast
  const ast = parseModule(model.getValue())
  modelAstCache.set(model.uri.toString(), { version: model.getVersionId(), ast })
  return ast
}

function astForContent(content: string): ModuleAst {
  const cached = contentAstCache.get(content)
  if (cached) return cached
  const ast = parseModule(content)
  contentAstCache.set(content, ast)
  if (contentAstCache.size > 24) {
    const first = contentAstCache.keys().next().value
    if (first !== undefined) contentAstCache.delete(first)
  }
  return ast
}

function projectSymbols(): ProjectSymbol[] {
  if (projectSymbolCache) return projectSymbolCache
  const symbols: ProjectSymbol[] = []
  for (const entry of moduleContext) {
    if (entry.content === undefined) continue
    let cached = moduleSymbolCache.get(entry.id)
    if (!cached || cached.content !== entry.content) {
      const ast = astForContent(entry.content)
      const collected: ProjectSymbol[] = []
      for (const symbol of ast.symbols) {
        if (symbol.scope !== 'module' || !symbol.isPublic) continue
        if (
          !['procedure', 'function', 'type', 'enum', 'constant', 'variable'].includes(symbol.kind)
        )
          continue
        collected.push({
          label: symbol.name,
          kind:
            symbol.kind === 'procedure'
              ? 'procedure'
              : symbol.kind === 'function'
                ? 'function'
                : symbol.kind === 'type'
                  ? 'type'
                  : symbol.kind === 'enum'
                    ? 'enum'
                    : symbol.kind === 'constant'
                      ? 'constant'
                      : 'variable',
          detail: symbol.typeName ?? `${MODULE_KIND_BADGE[entry.kind]} • ${entry.name}`
        })
      }
      cached = { content: entry.content, symbols: collected }
      moduleSymbolCache.set(entry.id, cached)
    }
    symbols.push(...cached.symbols)
  }
  projectSymbolCache = symbols
  return symbols
}

const COMPLETION_KIND: Record<string, monaco.languages.CompletionItemKind> = {
  keyword: monaco.languages.CompletionItemKind.Keyword,
  function: monaco.languages.CompletionItemKind.Function,
  variable: monaco.languages.CompletionItemKind.Variable,
  procedure: monaco.languages.CompletionItemKind.Method,
  property: monaco.languages.CompletionItemKind.Property,
  class: monaco.languages.CompletionItemKind.Class,
  module: monaco.languages.CompletionItemKind.Module,
  constant: monaco.languages.CompletionItemKind.Constant,
  type: monaco.languages.CompletionItemKind.Struct,
  enum: monaco.languages.CompletionItemKind.Enum,
  field: monaco.languages.CompletionItemKind.Field
}

interface InlineAiState {
  enabled: boolean
  ready: boolean
}

let inlineAiState: InlineAiState = { enabled: false, ready: false }
let lastInlineRequestAt = 0

export function setInlineAiState(state: InlineAiState): void {
  inlineAiState = state
}

function emptyInline(): monaco.languages.InlineCompletions {
  return { items: [] }
}

monaco.languages.registerInlineCompletionsProvider(VBA_LANGUAGE_ID, {
  debounceDelayMs: 700,
  provideInlineCompletions(model, position, _context, token) {
    if (token.isCancellationRequested) return emptyInline()
    const source = model.getValue()
    const offset = model.getOffsetAt(position)
    const local = localInlineSuggestion(source, offset)
    if (local) {
      const endColumn = local.includes('\n')
        ? model.getLineMaxColumn(position.lineNumber)
        : position.column
      return {
        items: [
          {
            insertText: local,
            range: new monaco.Range(
              position.lineNumber,
              position.column,
              position.lineNumber,
              endColumn
            )
          }
        ]
      }
    }

    if (!inlineAiState.enabled || !inlineAiState.ready) return emptyInline()
    const line = model.getLineContent(position.lineNumber)
    const before = line.slice(0, position.column - 1)
    if (!before.trim() || before.trimStart().startsWith("'")) return emptyInline()
    if (/^Attribute\s/i.test(before.trimStart())) return emptyInline()

    const now = Date.now()
    if (now - lastInlineRequestAt < 1200) return emptyInline()
    lastInlineRequestAt = now

    const lineEnd = position.column >= model.getLineMaxColumn(position.lineNumber)
    const prefix = source.slice(Math.max(0, offset - 2200), offset)
    const suffix = source.slice(offset, offset + 1600)
    const moduleName = decodeURIComponent(model.uri.path.replace(/^\//, ''))
    const requestId = crypto.randomUUID()

    return new Promise<monaco.languages.InlineCompletions>((resolve) => {
      let settled = false
      const finish = (text: string): void => {
        if (settled) return
        settled = true
        const insertText = text.trimEnd()
        if (!insertText || token.isCancellationRequested) {
          resolve(emptyInline())
          return
        }
        if (insertText.includes('\n') && !lineEnd) {
          resolve(emptyInline())
          return
        }
        const endColumn = insertText.includes('\n')
          ? model.getLineMaxColumn(position.lineNumber)
          : position.column
        resolve({
          items: [
            {
              insertText,
              range: new monaco.Range(
                position.lineNumber,
                position.column,
                position.lineNumber,
                endColumn
              )
            }
          ]
        })
      }
      const cancellation = token.onCancellationRequested(() => {
        void window.api.ai.cancel(requestId)
        finish('')
      })
      void window.api.ai
        .inline({ requestId, prefix, suffix, moduleName })
        .then((result) => finish(result.text))
        .catch(() => finish(''))
        .finally(() => cancellation.dispose())
    })
  },
  disposeInlineCompletions() {
    // A cancelização é tratada pelo token do Monaco.
  }
})

monaco.languages.registerCompletionItemProvider(VBA_LANGUAGE_ID, {
  triggerCharacters: ['.', '$'],
  provideCompletionItems(model, position) {
    const ast = astForModel(model)
    const content = model.getValue()
    const offset = model.getOffsetAt(position)
    const entries = getCompletions(ast, content, offset, projectSymbols())
    const word = model.getWordUntilPosition(position)
    const range = new monaco.Range(
      position.lineNumber,
      word.startColumn,
      position.lineNumber,
      word.endColumn
    )
    const suggestions: monaco.languages.CompletionItem[] = entries.map((entry, index) => ({
      label: entry.label,
      kind: COMPLETION_KIND[entry.kind] ?? monaco.languages.CompletionItemKind.Text,
      detail: entry.detail,
      documentation: entry.documentation ? { value: entry.documentation } : undefined,
      insertText: entry.label,
      range,
      sortText: `${String(index).padStart(4, '0')}`
    }))
    return { suggestions }
  }
})

monaco.languages.registerSignatureHelpProvider(VBA_LANGUAGE_ID, {
  signatureHelpTriggerCharacters: ['(', ','],
  provideSignatureHelp(model, position) {
    const context = signatureContext(model.getValue(), model.getOffsetAt(position))
    if (!context) return null
    const name = context.name
    const procedure = moduleContext
      .map((entry) => {
        const ast = astForContent(entry.content)
        return ast.procedures.find((item) => item.name.toLowerCase() === name.toLowerCase())
      })
      .find((item) => item !== undefined)
    const builtin = VBA_FUNCTIONS.find((item) => item.name.toLowerCase() === name.toLowerCase())

    let label = ''
    let documentation = ''
    let params: monaco.languages.SignatureInformation['parameters'] = []
    if (procedure) {
      const list = procedure.params ?? []
      label = `${procedure.name}(${list.map((p) => `${p.isByRef ? 'ByRef ' : ''}${p.name}${p.typeName ? ` As ${p.typeName}` : ''}`).join(', ')})${procedure.returnType ? ` As ${procedure.returnType}` : ''}`
      documentation = `Procedimento definido no módulo.`
      params = list.map((p) => ({ label: p.name, documentation: p.typeName ?? '' }))
    } else if (builtin?.signature) {
      label = builtin.signature
      documentation = builtin.documentation ?? ''
      params = label
        .slice(label.indexOf('(') + 1, label.lastIndexOf(')'))
        .split(',')
        .map((item) => ({ label: item.trim() }))
    } else {
      return null
    }

    return {
      value: {
        signatures: [
          {
            label,
            documentation,
            parameters: params,
            activeParameter: Math.min(context.activeParameter, Math.max(0, params.length - 1))
          }
        ],
        activeSignature: 0,
        activeParameter: Math.min(context.activeParameter, Math.max(0, params.length - 1))
      },
      dispose() {
        // nothing to dispose
      }
    }
  }
})

function locateInOtherModules(name: string): monaco.languages.Location | null {
  for (const entry of moduleContext) {
    const ast = astForContent(entry.content)
    const symbol = ast.symbols.find(
      (item) =>
        item.isPublic &&
        item.name.toLowerCase() === name.toLowerCase() &&
        ['procedure', 'function', 'property', 'type', 'enum'].includes(item.kind)
    )
    if (symbol) {
      const start = new monaco.Position(
        symbol.selectionRange.start.line,
        symbol.selectionRange.start.column
      )
      const end = new monaco.Position(
        symbol.selectionRange.end.line,
        symbol.selectionRange.end.column
      )
      return {
        uri: moduleUri(entry.id),
        range: new monaco.Range(start.lineNumber, start.column, end.lineNumber, end.column)
      }
    }
  }
  return null
}

monaco.languages.registerDefinitionProvider(VBA_LANGUAGE_ID, {
  provideDefinition(model, position) {
    const word = wordAt(model.getValue(), model.getOffsetAt(position))
    if (!word) return null
    const ast = astForModel(model)
    const symbol = ast.symbols.find((item) => item.name.toLowerCase() === word.word.toLowerCase())
    if (symbol) {
      const start = new monaco.Position(
        symbol.selectionRange.start.line,
        symbol.selectionRange.start.column
      )
      const end = new monaco.Position(
        symbol.selectionRange.end.line,
        symbol.selectionRange.end.column
      )
      return {
        uri: model.uri,
        range: new monaco.Range(start.lineNumber, start.column, end.lineNumber, end.column)
      }
    }
    const other = locateInOtherModules(word.word)
    if (other) return other
    // Builtins: jump to the first occurrence is not useful; return nothing.
    return null
  }
})

monaco.languages.registerReferenceProvider(VBA_LANGUAGE_ID, {
  provideReferences(model, position, context) {
    const word = wordAt(model.getValue(), model.getOffsetAt(position))
    if (!word) return []
    const results: monaco.languages.Location[] = []
    const collect = (uri: monaco.Uri, content: string): void => {
      const ast = astForContent(content)
      for (const reference of ast.references) {
        if (reference.name.toLowerCase() !== word.word.toLowerCase()) continue
        const start = new monaco.Position(reference.range.start.line, reference.range.start.column)
        const end = new monaco.Position(reference.range.end.line, reference.range.end.column)
        results.push({
          uri,
          range: new monaco.Range(start.lineNumber, start.column, end.lineNumber, end.column)
        })
      }
    }
    collect(model.uri, model.getValue())
    if (context.includeDeclaration) {
      const ast = astForModel(model)
      for (const symbol of ast.symbols) {
        if (symbol.name.toLowerCase() !== word.word.toLowerCase()) continue
        const start = new monaco.Position(
          symbol.selectionRange.start.line,
          symbol.selectionRange.start.column
        )
        const end = new monaco.Position(
          symbol.selectionRange.end.line,
          symbol.selectionRange.end.column
        )
        results.push({
          uri: model.uri,
          range: new monaco.Range(start.lineNumber, start.column, end.lineNumber, end.column)
        })
      }
    }
    for (const entry of moduleContext) {
      if (entry.id === decodeURIComponent(model.uri.path.replace(/^\//, ''))) continue
      collect(moduleUri(entry.id), entry.content)
    }
    return results
  }
})

monaco.languages.registerHoverProvider(VBA_LANGUAGE_ID, {
  provideHover(model, position) {
    const result = hoverFor(astForModel(model), model.getValue(), model.getOffsetAt(position))
    if (!result) return null
    return {
      contents: [{ value: result.contents }],
      range: new monaco.Range(
        result.range.start.line,
        result.range.start.column,
        result.range.end.line,
        result.range.end.column
      )
    }
  }
})

const SYMBOL_KIND: Record<string, monaco.languages.SymbolKind> = {
  procedure: monaco.languages.SymbolKind.Method,
  function: monaco.languages.SymbolKind.Function,
  property: monaco.languages.SymbolKind.Property,
  type: monaco.languages.SymbolKind.Struct,
  enum: monaco.languages.SymbolKind.Enum,
  variable: monaco.languages.SymbolKind.Variable,
  constant: monaco.languages.SymbolKind.Constant,
  parameter: monaco.languages.SymbolKind.Variable,
  event: monaco.languages.SymbolKind.Event
}

monaco.languages.registerDocumentSymbolProvider(VBA_LANGUAGE_ID, {
  provideDocumentSymbols(model) {
    const ast = astForModel(model)
    const toSymbol = (
      item: ReturnType<typeof outlineSymbols>[number]
    ): monaco.languages.DocumentSymbol => ({
      name: item.name,
      detail: item.detail ?? '',
      kind: SYMBOL_KIND[item.kind] ?? monaco.languages.SymbolKind.Variable,
      tags: [],
      range: new monaco.Range(
        item.range.start.line,
        item.range.start.column,
        item.range.end.line,
        item.range.end.column
      ),
      selectionRange: new monaco.Range(
        item.selectionRange.start.line,
        item.selectionRange.start.column,
        item.selectionRange.end.line,
        item.selectionRange.end.column
      ),
      children: item.children?.map(toSymbol) ?? []
    })
    return outlineSymbols(ast).map(toSymbol)
  }
})

monaco.languages.registerFoldingRangeProvider(VBA_LANGUAGE_ID, {
  provideFoldingRanges(model) {
    return foldingRanges(astForModel(model)).map((range) => ({
      start: range.startLine,
      end: range.endLine,
      kind: monaco.languages.FoldingRangeKind.Region
    }))
  }
})

monaco.languages.registerDocumentFormattingEditProvider(VBA_LANGUAGE_ID, {
  provideDocumentFormattingEdits(model) {
    return [{ range: model.getFullModelRange(), text: formatModule(model.getValue()) }]
  }
})

monaco.languages.registerDocumentRangeFormattingEditProvider(VBA_LANGUAGE_ID, {
  provideDocumentRangeFormattingEdits(model, range) {
    const text = formatRange(model.getValue(), range.startLineNumber, range.endLineNumber)
    return [{ range, text }]
  }
})

monaco.languages.registerCodeActionProvider(VBA_LANGUAGE_ID, {
  provideCodeActions(model, _range, context) {
    const actions: monaco.languages.CodeAction[] = []
    for (const marker of context.markers) {
      if (marker.code === 'VB010') {
        actions.push({
          title: 'Adicionar "Option Explicit" ao módulo',
          kind: 'quickfix',
          diagnostics: [marker],
          edit: {
            edits: [
              {
                resource: model.uri,
                versionId: undefined,
                textEdit: { range: new monaco.Range(1, 1, 1, 1), text: 'Option Explicit\n\n' }
              }
            ]
          }
        })
      }
    }
    return { actions, dispose: () => {} }
  }
})

export function analyzeModel(model: monaco.editor.ITextModel): ReturnType<typeof analyzeModule> {
  return analyzeModule(model.getValue(), astForModel(model))
}

export function offsetToPosition(
  content: string,
  offset: number
): { line: number; column: number } {
  return positionAt(content, offset)
}

export { monaco }
