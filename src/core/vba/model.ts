/**
 * Canonical, framework-free model of a VBA project.
 *
 * This module is the single source of truth shared by the reader (MS-OVBA),
 * the static analyser and the renderer. It contains no Electron, DOM or Node
 * specific API so it can be imported anywhere and tested in isolation.
 */

export type ModuleKind = 'module' | 'class' | 'form' | 'document' | 'ribbon'

export interface VbaReference {
  /** Library name as declared in the PROJECT stream (e.g. `stdole`). */
  name: string
  /** GUID/version/path descriptor (`*\G{GUID}#x.y#0#path#description`). */
  libid: string
}

/** Designer metadata that can be read without decoding the binary control
 * stream. Dimensions are in twips, exactly as VBE stores them. */
export interface VbaFormInfo {
  caption?: string
  width: number
  height: number
  /** CFB storage that owns `VBFrame`, `f` and the embedded controls. */
  storagePath: string
  /** True when the `f` stream (MS-OFORMS control data) is present. */
  hasBinaryDesigner: boolean
}

export interface VbaModule {
  /** Stable identifier inside the project (`kind:Name`, lower-cased name part). */
  id: string
  /** VB_Name value, or the stream name when the attribute is missing. */
  name: string
  /** Stream name inside the VBA storage (usually equals `name`). */
  streamName: string
  kind: ModuleKind
  /** Code without the leading `Attribute` block, normalised to LF endings. */
  content: string
  /** Original `Attribute VB_*` lines (CRLF, no trailing newline). */
  attributes: string[]
  /** Friendly name (worksheet name / form caption) when known. */
  displayName?: string
  /** Full path of the CFB stream, kept so writes target the exact stream. */
  sourceStreamPath?: string
  /** Byte offset of the compressed container inside that stream. */
  textOffset?: number
  /** Codepage used to encode/decode this module's text. */
  codePage: number
  /** Designer/type information read from the PROJECT stream. */
  docString?: string
  /** UserForm designer metadata (only for `kind === 'form'`). */
  form?: VbaFormInfo
  readOnly?: boolean
  /** `true` when the module only exists in memory (created by the user). */
  isNew?: boolean
}

export interface VbaProject {
  id: string
  /** Project name (`Name` in the PROJECT stream, fallback: file name). */
  name: string
  fileName: string
  filePath?: string
  /** Code name of ThisWorkbook (used for `ThisWorkbook`-style navigation). */
  workbookName: string
  codePage: number
  modules: VbaModule[]
  references: VbaReference[]
  /** Document modules (ThisWorkbook + worksheets/charts). */
  documents: VbaDocumentInfo[]
  /** Ribbon customisation XML, when present in the package. */
  ribbon?: VbaModule
  /** Digital-signature parts found in the OOXML package. */
  signatures: string[]
  warnings: string[]
}

export interface VbaDocumentInfo {
  moduleId: string
  /** Worksheet/Workbook code name (`Sheet1`, `ThisWorkbook`). */
  codeName: string
  /** Sheet tab name (`Pauta`, ...). */
  displayName: string
}

export type ModuleKindLabel = 'Module' | 'Class Module' | 'UserForm' | 'Document' | 'Ribbon'

export const MODULE_KIND_LABEL: Record<ModuleKind, ModuleKindLabel> = {
  module: 'Module',
  class: 'Class Module',
  form: 'UserForm',
  document: 'Document',
  ribbon: 'Ribbon'
}

export const MODULE_EXTENSION: Record<ModuleKind, string> = {
  module: '.bas',
  class: '.cls',
  form: '.frm',
  document: '.cls',
  ribbon: '.xml'
}

export function moduleId(kind: ModuleKind, name: string): string {
  return `${kind}:${name.toLowerCase()}`
}

/**
 * Ensures a module name is a valid VBA identifier (letter first, <= 31 chars,
 * ASCII letters/digits/underscore). Returns `null` when it cannot be used.
 */
export function isValidModuleName(name: string): boolean {
  return /^[A-Za-z][A-Za-z0-9_]{0,30}$/.test(name) && !RESERVED_NAMES.has(name.toLowerCase())
}

const RESERVED_NAMES = new Set([
  'sub',
  'function',
  'property',
  'end',
  'if',
  'then',
  'else',
  'elseif',
  'for',
  'next',
  'do',
  'loop',
  'while',
  'wend',
  'select',
  'case',
  'with',
  'dim',
  'const',
  'public',
  'private',
  'friend',
  'static',
  'global',
  'option',
  'type',
  'enum',
  'declare',
  'event',
  'raiseevent',
  'on',
  'goto',
  'exit',
  'let',
  'set',
  'new',
  'me'
])
