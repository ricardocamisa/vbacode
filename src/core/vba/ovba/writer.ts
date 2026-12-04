/**
 * MS-OVBA writer.
 *
 * Writes module text back into an existing project without touching anything
 * else: the OLE container is patched in place, the `dir` index is updated for
 * renamed/added modules, and the PROJECT stream receives the new declarations.
 *
 * Edited modules are rewritten without a performance cache (0xFFFFFFFF marker)
 * so Excel never executes stale compiled code; `dir` points at offset 4 where
 * the fresh CompressedContainer starts.
 */

import JSZip from 'jszip'
import * as CFB from 'cfb'
import { compressContainer } from './compress'
import { encodeText, decodeText, DEFAULT_CODE_PAGE } from './codepage'
import { parseDirStream, MODULE_TYPE_DOCUMENT, type DirModuleRecord } from './dirStream'
import { decompressContainer } from './decompress'
import type { VbaModule, VbaProject } from '../model'

export class ProjectWriteError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ProjectWriteError'
  }
}

export interface ModuleWrite {
  /** Current module state (content/attributes/name/kind). */
  module: VbaModule
  /** Module as originally read; absent for modules created in memory. */
  original?: VbaModule
  /** Set when the module was renamed by the user. */
  renamedFrom?: string
}

export interface WriteTarget {
  /** Inner OLE container (vbaProject.bin or a .xls file). */
  container: Uint8Array
  /** Original OOXML package, when the project came from .xlsm/.xlam/.xlsb. */
  package?: Uint8Array
  /** Zip entry that holds the container, e.g. `xl/vbaProject.bin`. */
  entryName?: string
  /** Optional RibbonX part to add or replace in the package. */
  ribbon?: { xml: string; path?: string }
}

export interface WriteResult {
  bytes: Uint8Array
  warnings: string[]
  touchedModules: number
}

const NO_CACHE = 0xffffffff

function buildModuleText(module: VbaModule, name: string): string {
  const attributes = [...module.attributes]
  const nameIndex = attributes.findIndex((line) => /^\s*Attribute\s+VB_Name\s*=/i.test(line))
  const nameLine = `Attribute VB_Name = "${name}"`
  if (nameIndex >= 0) attributes[nameIndex] = nameLine
  else attributes.unshift(nameLine)

  const code = module.content.replace(/\r\n/g, '\n').replace(/\r/g, '\n').replace(/\n/g, '\r\n')
  let text = attributes.join('\r\n')
  if (code.trim().length > 0) text += `\r\n${code}`
  if (!text.endsWith('\r\n')) text += '\r\n'
  return text
}

function uint32(value: number): number[] {
  return [value & 0xff, (value >>> 8) & 0xff, (value >>> 16) & 0xff, (value >>> 24) & 0xff]
}

function record(id: number, data: Uint8Array): number[] {
  return [id & 0xff, (id >>> 8) & 0xff, ...uint32(data.length), ...data]
}

function utf16(value: string): Uint8Array {
  const bytes = new Uint8Array(value.length * 2)
  for (let index = 0; index < value.length; index++) {
    const code = value.charCodeAt(index)
    bytes[index * 2] = code & 0xff
    bytes[index * 2 + 1] = code >> 8
  }
  return bytes
}

function serializeModuleRecord(
  recordData: DirModuleRecord,
  codePage: number,
  nameOverride?: string,
  offsetOverride?: number,
  streamNameOverride?: string
): number[] {
  const name = nameOverride ?? recordData.name
  const streamName = streamNameOverride ?? recordData.streamName
  const docString = recordData.docString
  const offset = offsetOverride ?? recordData.textOffset
  const typeFlag = recordData.typeFlag || 0x21

  const parts: number[] = []
  parts.push(...record(0x0019, encodeText(name, codePage)))
  parts.push(...record(0x0047, utf16(name)))
  parts.push(...record(0x001a, encodeText(streamName, codePage)))
  parts.push(...record(0x0032, utf16(streamName)))
  parts.push(...record(0x001c, docString ? encodeText(docString, codePage) : new Uint8Array()))
  parts.push(...record(0x0048, docString ? utf16(docString) : new Uint8Array()))
  parts.push(...record(0x0031, new Uint8Array(uint32(offset))))
  parts.push(...record(0x001e, new Uint8Array(uint32(recordData.helpContext ?? 0))))
  parts.push(...record(0x002c, new Uint8Array([0, 0])))
  parts.push(...[typeFlag & 0xff, (typeFlag >>> 8) & 0xff, ...uint32(0)])
  if (recordData.readOnly) parts.push(...[0x25, 0x00, ...uint32(0)])
  if (recordData.isPrivate) parts.push(...[0x28, 0x00, ...uint32(0)])
  parts.push(...record(0x002b, new Uint8Array()))
  return parts
}

function rebuildDirStream(
  dirBytes: Uint8Array,
  codePage: number,
  renames: Map<string, string>,
  streamRenames: Map<string, string>,
  offsets: Map<string, number>,
  additions: VbaModule[],
  deletions: Set<string>
): { data: Uint8Array; changed: boolean } {
  const info = parseDirStream(dirBytes, codePage)
  const payload = dirBytes[0] === 0x01 ? decompressContainer(dirBytes).data : dirBytes

  if (info.modules.length === 0 && additions.length > 0) {
    throw new ProjectWriteError('The VBA project dir stream could not be read; aborting write.')
  }

  const out: number[] = []
  let cursor = 0
  let changed = false

  for (const entry of info.modules) {
    if (entry.start > cursor) out.push(...payload.subarray(cursor, entry.start))
    if (deletions.has(entry.name.toLowerCase()) || deletions.has(entry.streamName.toLowerCase())) {
      cursor = entry.end
      changed = true
      continue
    }
    const renameKey = entry.name.toLowerCase()
    const newName = renames.get(renameKey)
    const newStreamName = streamRenames.get(renameKey)
    const newOffset = offsets.get(renameKey) ?? offsets.get((newName ?? entry.name).toLowerCase())
    if (newName || newStreamName || newOffset !== undefined) {
      out.push(...serializeModuleRecord(entry, codePage, newName, newOffset, newStreamName))
      changed = true
    } else {
      out.push(...payload.subarray(entry.start, entry.end))
    }
    cursor = entry.end
  }
  if (cursor < payload.length) out.push(...payload.subarray(cursor))

  for (const module of additions) {
    changed = true
    const pseudo: DirModuleRecord = {
      name: module.name,
      streamName: module.streamName || module.name,
      docString: module.displayName ?? '',
      textOffset: 4,
      typeFlag: module.kind === 'module' ? 0x21 : MODULE_TYPE_DOCUMENT,
      readOnly: false,
      isPrivate: false,
      helpContext: 0,
      start: 0,
      end: 0
    }
    out.push(...serializeModuleRecord(pseudo, codePage))
  }

  if (!changed) return { data: dirBytes, changed: false }
  return { data: compressContainer(new Uint8Array(out)), changed: true }
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/** PROJECTwm is a parallel name index used by VBE. Excel rejects a project when
 * it still lists a module that was deleted from `dir` and `PROJECT`, so the
 * three structures are always kept in lockstep. */
function buildProjectWm(modules: DirModuleRecord[], codePage: number): Uint8Array {
  const parts: number[] = []
  for (const module of modules) {
    parts.push(...encodeText(module.name, codePage), 0)
    parts.push(...utf16(module.name), 0, 0)
  }
  parts.push(0, 0)
  return Uint8Array.from(parts)
}

function updateWorkspaceText(
  text: string,
  renames: Map<string, string>,
  deletions: Set<string>
): { text: string; changed: boolean } {
  if (renames.size === 0 && deletions.size === 0) return { text, changed: false }
  const lines = text.split(/\r?\n/)
  let inWorkspace = false
  let changed = false
  const output = lines.filter((line) => {
    if (/^\[Workspace\]/i.test(line)) {
      inWorkspace = true
      return true
    }
    if (inWorkspace && /^\[/.test(line)) {
      inWorkspace = false
      return true
    }
    if (!inWorkspace) return true
    const match = /^([^=\r\n]+)=/.exec(line)
    if (!match) return true
    const key = match[1].trim().toLowerCase()
    if (deletions.has(key)) {
      changed = true
      return false
    }
    const replacement = renames.get(key)
    if (replacement) {
      changed = true
      return `${replacement}${line.slice(match[0].length - 1)}`
    }
    return true
  })
  return { text: output.join('\r\n'), changed }
}

function updateProjectText(
  text: string,
  additions: VbaModule[],
  renames: Map<string, string>,
  deletions: Set<string>
): { text: string; changed: boolean } {
  let next = text
  let changed = false

  if (deletions.size > 0) {
    const kept: string[] = []
    for (const line of next.split(/\r?\n/)) {
      const declaration = /^(Module|Class|BaseClass|Document)=([^/\r\n]+)/i.exec(line)
      if (declaration && deletions.has(declaration[2].trim().toLowerCase())) {
        changed = true
        continue
      }
      kept.push(line)
    }
    next = kept.join('\r\n')
  }

  for (const [oldName, newName] of renames) {
    const patterns = [
      new RegExp(`^Module=${escapeRegExp(oldName)}$`, 'gim'),
      new RegExp(`^Class=${escapeRegExp(oldName)}$`, 'gim'),
      new RegExp(`^BaseClass=${escapeRegExp(oldName)}$`, 'gim')
    ]
    for (const pattern of patterns) {
      const replaced = next.replace(
        pattern,
        (match) => `${match.slice(0, 1 + match.indexOf('='))}${newName}`
      )
      if (replaced !== next) {
        next = replaced
        changed = true
      }
    }
  }

  const lines: string[] = []
  for (const module of additions) {
    if (module.kind === 'module') lines.push(`Module=${module.name}`)
    else if (module.kind === 'class') lines.push(`Class=${module.name}`)
    else if (module.kind === 'form') lines.push(`BaseClass=${module.name}`)
    else if (module.kind === 'document') lines.push(`Document=${module.name}/&H00000000`)
  }

  if (lines.length > 0) {
    const insertionPoint = next.search(/^\[Host Extender Info\]/im)
    if (insertionPoint >= 0) {
      next = `${next.slice(0, insertionPoint)}${lines.join('\r\n')}\r\n${next.slice(insertionPoint)}`
    } else {
      if (!next.endsWith('\r\n')) next += '\r\n'
      next += `${lines.join('\r\n')}\r\n`
    }
    changed = true
  }

  const workspace = updateWorkspaceText(next, renames, deletions)
  if (workspace.changed) {
    next = workspace.text
    changed = true
  }

  return { text: next, changed }
}

function normalizeCfbPath(path: string): string {
  return path
    .toLowerCase()
    .split('/')
    .map((segment) =>
      segment.length > 0 && (segment.charCodeAt(0) === 0x01 || segment.charCodeAt(0) === 0x03)
        ? segment.slice(1)
        : segment
    )
    .join('/')
}

function findPath(cfb: CFB.CFB$Container, path: string | undefined): string | null {
  if (!path) return null
  const index = cfb.FullPaths.findIndex(
    (candidate, position) => candidate === path && cfb.FileIndex[position].type !== 0
  )
  if (index >= 0) return cfb.FullPaths[index]
  const target = normalizeCfbPath(path)
  const matches = cfb.FullPaths.map((candidate, position) => ({ candidate, position })).filter(
    (item) =>
      cfb.FileIndex[item.position].type !== 0 &&
      (normalizeCfbPath(item.candidate) === target ||
        normalizeCfbPath(item.candidate).endsWith(target))
  )
  return matches.length === 1 ? matches[0].candidate : null
}

function findEntry(cfb: CFB.CFB$Container, path: string | undefined): CFB.CFB$Entry | null {
  const found = findPath(cfb, path)
  if (!found) return null
  const index = cfb.FullPaths.indexOf(found)
  return index >= 0 ? cfb.FileIndex[index] : null
}

function findDeletedIndex(cfb: CFB.CFB$Container, path: string): number {
  return cfb.FullPaths.findIndex(
    (candidate, position) => candidate === path && cfb.FileIndex[position].type === 0
  )
}

function entryBytes(entry: CFB.CFB$Entry): Uint8Array {
  const content = entry.content
  if (!content) return new Uint8Array()
  return content instanceof Uint8Array ? content : new Uint8Array(content as number[])
}

function setEntryContent(entry: CFB.CFB$Entry, bytes: Uint8Array): void {
  entry.content = Array.from(bytes)
  entry.size = bytes.length
}

function markDeleted(cfb: CFB.CFB$Container, path: string): boolean {
  const index = cfb.FullPaths.findIndex((candidate) => candidate === path)
  if (index < 0) return false
  const entry = cfb.FileIndex[index]
  // Do NOT splice the arrays: CFB's directory tree stores sibling/child
  // indices, so removing an element invalidates every later pointer. Marking
  // the entry as unused and forcing a full rebuild is the safe approach.
  entry.type = 0
  entry.content = []
  entry.size = 0
  return true
}

function deleteSubtree(cfb: CFB.CFB$Container, root: string): boolean {
  const prefix = `${root}/`
  let removed = false
  for (let index = 0; index < cfb.FullPaths.length; index++) {
    const path = cfb.FullPaths[index]
    if (path === root || path.startsWith(prefix)) {
      const entry = cfb.FileIndex[index]
      entry.type = 0
      entry.content = []
      entry.size = 0
      removed = true
    }
  }
  return removed
}

function moveSubtree(cfb: CFB.CFB$Container, oldPath: string, newPath: string): boolean {
  const prefix = `${oldPath}/`
  let moved = false
  for (let index = 0; index < cfb.FullPaths.length; index++) {
    const path = cfb.FullPaths[index]
    if (path !== oldPath && !path.startsWith(prefix)) continue
    const next = `${newPath}${path.slice(oldPath.length)}`
    const entry = cfb.FileIndex[index]
    cfb.FullPaths[index] = next
    entry.name = next.split('/').pop() ?? next
    moved = true
  }
  return moved
}

function formStoragePath(module: VbaModule): string | null {
  if (module.kind !== 'form') return null
  const stream = module.streamName || module.name
  return `Root Entry/${stream}`
}

interface FormStorageSnapshot {
  name: string
  streams: Map<string, Uint8Array>
}

function collectFormStorage(cfb: CFB.CFB$Container, name: string): FormStorageSnapshot | null {
  const prefix = normalizeCfbPath(`Root Entry/${name}`)
  const streams = new Map<string, Uint8Array>()
  for (let index = 0; index < cfb.FullPaths.length; index++) {
    const entry = cfb.FileIndex[index]
    if (entry.type !== 2 || !entry.content) continue
    const path = normalizeCfbPath(cfb.FullPaths[index] ?? '')
    if (!path.startsWith(`${prefix}/`)) continue
    streams.set(path.slice(prefix.length + 1), entryBytes(entry))
  }
  return streams.size > 0 ? { name, streams } : null
}

function equalBytes(left: Uint8Array, right: Uint8Array): boolean {
  if (left.length !== right.length) return false
  for (let index = 0; index < left.length; index++) {
    if (left[index] !== right[index]) return false
  }
  return true
}

/**
 * The form designer is opaque binary data. Before accepting a write we compare
 * every stream under the form storage with the original container. Editing VBA
 * code must never mutate `f`, `o`, `VBFrame` or nested control streams.
 */
function verifyFormDesigners(
  original: Uint8Array,
  patched: Uint8Array,
  project: VbaProject,
  writes: ModuleWrite[],
  deletions: Set<string>
): void {
  const originals = new Map<string, FormStorageSnapshot>()
  const before = CFB.read(original, { type: 'array' })
  for (const module of project.modules) {
    if (module.kind !== 'form') continue
    const snapshot = collectFormStorage(before, module.streamName || module.name)
    if (snapshot) originals.set(module.name.toLowerCase(), snapshot)
  }
  if (originals.size === 0) return

  const after = CFB.read(patched, { type: 'array' })
  const renamed = new Map<string, string>()
  for (const write of writes) {
    if (write.original?.kind === 'form' && write.renamedFrom) {
      renamed.set(write.original.name.toLowerCase(), write.module.name)
    }
  }

  for (const [key, snapshot] of originals) {
    const originalName = project.modules.find((module) => module.name.toLowerCase() === key)?.name
    const finalName = renamed.get(key) ?? originalName ?? snapshot.name
    if (deletions.has(key)) {
      if (collectFormStorage(after, finalName)) {
        throw new ProjectWriteError(
          `A gravação deixou o designer do formulário eliminado "${snapshot.name}" no ficheiro.`
        )
      }
      continue
    }

    const current = collectFormStorage(after, finalName)
    if (!current) {
      throw new ProjectWriteError(
        `A gravação removeu o designer do formulário "${snapshot.name}"; operação cancelada.`
      )
    }
    const wasRenamed = renamed.has(key)
    for (const [streamName, bytes] of snapshot.streams) {
      // VBFrame stores the designer name and is the only stream that may change
      // during a rename. All control binary data must remain byte-identical.
      if (wasRenamed && streamName === 'vbframe') continue
      const copy = current.streams.get(streamName)
      if (!copy || !equalBytes(bytes, copy)) {
        throw new ProjectWriteError(
          `A gravação alterou o designer do formulário "${snapshot.name}" (stream ${streamName}); operação cancelada.`
        )
      }
    }
  }
}

/** The form designer stores the code name in `VBFrame`; moving the storage
 * alone leaves VBE with a component whose name no longer matches. */
function renameFormDesigner(
  cfb: CFB.CFB$Container,
  storagePath: string,
  oldName: string,
  newName: string,
  codePage: number
): void {
  const frameEntry = findEntry(cfb, `${storagePath}/VBFrame`)
  if (!frameEntry) return
  const text = decodeText(entryBytes(frameEntry), codePage)
  const pattern = new RegExp(
    `(Begin\\s+\\{[^}]+\\}\\s+)${oldName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?=\\s)`
  )
  const updated = text.replace(pattern, `$1${newName}`)
  if (updated !== text) setEntryContent(frameEntry, encodeText(updated, codePage))
}

function normalizeRibbonPath(path: string | undefined): string {
  const candidate = (path ?? 'customUI/customUI.xml').replace(/\\/g, '/').replace(/^\/+/, '')
  if (
    !candidate.startsWith('customUI/') ||
    !candidate.toLowerCase().endsWith('.xml') ||
    candidate.includes('..') ||
    candidate.split('/').some((part) => !part || part.includes('\u0000'))
  ) {
    throw new ProjectWriteError('Caminho inválido para a parte customUI.xml.')
  }
  return candidate
}

function ensureRibbonRelationship(rels: string, partPath: string): string {
  const is2010 = /customui14\.xml$/i.test(partPath)
  const type = is2010
    ? 'http://schemas.microsoft.com/office/2007/relationships/ui/extensibility'
    : 'http://schemas.microsoft.com/office/2006/relationships/ui/extensibility'
  // OPC exige um destino relativo à origem (sem barra inicial). Usar "/"
  // aqui faz o Excel ignorar ou reparar silenciosamente a parte customUI.
  const target = partPath.replace(/^\/+/, '')
  const relationPattern =
    /<Relationship\b[^>]*Type="(?:http|https):\/\/schemas\.microsoft\.com\/office\/(?:2006|2007)\/relationships\/ui\/extensibility"[^>]*\/>/i
  const existing = relationPattern.exec(rels)
  if (existing) {
    const id = /\bId="([^"]+)"/i.exec(existing[0])?.[1] ?? 'customUIRelID'
    const replacement = `<Relationship Id="${id}" Type="${type}" Target="${target}" />`
    return rels.replace(existing[0], replacement)
  }
  if (!/<\/Relationships>/i.test(rels)) {
    throw new ProjectWriteError('O pacote não contém um ficheiro _rels/.rels válido.')
  }
  return rels.replace(
    /<\/Relationships>/i,
    `  <Relationship Id="customUIRelID" Type="${type}" Target="${target}" />\n</Relationships>`
  )
}

async function applyRibbonToPackage(
  zip: JSZip,
  ribbon: { xml: string; path?: string },
  warnings: string[]
): Promise<void> {
  const path = normalizeRibbonPath(ribbon.path)
  if (ribbon.xml.length > 2 * 1024 * 1024) {
    throw new ProjectWriteError('O customUI.xml excede o limite de 2 MB.')
  }
  zip.file(path, ribbon.xml)

  const relsPath = '_rels/.rels'
  const relsFile = zip.file(relsPath)
  const rels = relsFile
    ? await relsFile.async('text')
    : '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">\n</Relationships>'
  if (!relsFile)
    warnings.push('O pacote não tinha _rels/.rels; foi criado para registar o RibbonX.')
  zip.file(relsPath, ensureRibbonRelationship(rels, path))
}

export async function writeVbaProject(
  target: WriteTarget,
  project: VbaProject,
  writes: ModuleWrite[],
  deletes: VbaModule[] = []
): Promise<WriteResult> {
  const warnings: string[] = []
  const codePage = project.codePage || DEFAULT_CODE_PAGE
  const cfb = CFB.read(target.container, { type: 'array' })

  const renames = new Map<string, string>()
  const streamRenames = new Map<string, string>()
  const offsets = new Map<string, number>()
  const additions: VbaModule[] = []
  const deletions = new Set(deletes.map((module) => module.name.toLowerCase()))

  for (const module of deletes) {
    if (module.kind === 'document' || module.kind === 'ribbon') {
      throw new ProjectWriteError(
        `Module "${module.name}" is a host document and cannot be deleted without damaging the workbook.`
      )
    }
    const streamPath = module.sourceStreamPath
    deletions.add(module.name.toLowerCase())
    if (module.streamName) deletions.add(module.streamName.toLowerCase())

    const storagePath = formStoragePath(module)
    if (storagePath) {
      const removedStorage = deleteSubtree(cfb, storagePath)
      if (!removedStorage) {
        warnings.push(
          `Form designer storage "${storagePath}" was not found; only the code stream was removed.`
        )
      }
    }

    if (!streamPath) continue
    const fullPath = findPath(cfb, streamPath)
    if (fullPath) {
      markDeleted(cfb, fullPath)
    } else {
      warnings.push(
        `Module stream "${streamPath}" was not found; the module entry was removed from PROJECT only.`
      )
    }
  }

  const existingStreamNames = new Set(
    cfb.FullPaths.map((path, index) => ({ path, index }))
      .filter((item) => item.index >= 0 && cfb.FileIndex[item.index].type !== 0)
      .map((item) => item.path)
      .filter((path) => /\/vba\//i.test(path))
      .map((path) => (path.split('/').pop() ?? '').toLowerCase())
  )

  for (const write of writes) {
    const current = write.module
    const original = write.original
    let streamPath = original?.sourceStreamPath

    if (original && write.renamedFrom) {
      const oldKey = write.renamedFrom.toLowerCase()
      renames.set(oldKey, current.name)
      streamRenames.set(oldKey, current.name)

      const oldFullPath = findPath(cfb, original.sourceStreamPath)
      const newFullPath = `Root Entry/VBA/${current.name}`
      if (oldFullPath && oldFullPath !== newFullPath) {
        if (findPath(cfb, newFullPath)) {
          throw new ProjectWriteError(
            `A module stream named "${current.name}" already exists in this project.`
          )
        }
        if (findDeletedIndex(cfb, newFullPath) >= 0) {
          throw new ProjectWriteError(
            `Não é possível renomear para "${current.name}" na mesma gravação em que esse módulo é eliminado. Guarde primeiro a eliminação.`
          )
        }
        moveSubtree(cfb, oldFullPath, newFullPath)
        streamPath = newFullPath
      }

      const oldStorage = formStoragePath(original)
      if (oldStorage && oldStorage.toLowerCase() !== `root entry/${current.name}`.toLowerCase()) {
        const newStorage = `Root Entry/${current.name}`
        if (findPath(cfb, newStorage)) {
          throw new ProjectWriteError(
            `A form designer storage named "${current.name}" already exists in this project.`
          )
        }
        if (findDeletedIndex(cfb, newStorage) >= 0) {
          throw new ProjectWriteError(
            `Não é possível renomear o formulário para "${current.name}" na mesma gravação em que esse formulário é eliminado. Guarde primeiro a eliminação.`
          )
        }
        if (moveSubtree(cfb, oldStorage, newStorage)) {
          renameFormDesigner(
            cfb,
            newStorage,
            original.streamName || original.name,
            current.name,
            codePage
          )
        }
      }
    }

    if (!streamPath) {
      const streamName = current.streamName || current.name
      if (!/^[A-Za-z][A-Za-z0-9_]{0,30}$/.test(streamName)) {
        throw new ProjectWriteError(
          `Invalid module name "${streamName}". Use letters, digits and underscores (max 31 characters).`
        )
      }
      if (existingStreamNames.has(streamName.toLowerCase())) {
        throw new ProjectWriteError(
          `A module stream named "${streamName}" already exists in this project.`
        )
      }
      streamPath = `Root Entry/VBA/${streamName}`
      additions.push(current)
      existingStreamNames.add(streamName.toLowerCase())
    }

    const text = buildModuleText(current, current.name)
    const container = compressContainer(encodeText(text, codePage))
    const stream = new Uint8Array(4 + container.length)
    stream.set(uint32(NO_CACHE), 0)
    stream.set(container, 4)

    const entry = findEntry(cfb, streamPath)
    if (!entry) {
      if (findDeletedIndex(cfb, streamPath) >= 0) {
        throw new ProjectWriteError(
          `O módulo "${current.name}" foi eliminado e recriado na mesma gravação. Guarde primeiro a eliminação e volte a criar o módulo; o VBE mantém um índice compilado que não é atualizado nesta operação.`
        )
      }
      CFB.utils.cfb_add(cfb, streamPath, Array.from(stream))
    } else {
      setEntryContent(entry, stream)
    }

    offsets.set(current.name.toLowerCase(), 4)
    if (original && write.renamedFrom) offsets.set(write.renamedFrom.toLowerCase(), 4)
  }

  let finalDirBytes: Uint8Array | null = null
  const dirEntry = findEntry(cfb, 'Root Entry/VBA/dir')
  if (!dirEntry) {
    if (additions.length > 0)
      warnings.push('The project has no dir stream; new modules may be invisible to VBE.')
  } else {
    const rebuilt = rebuildDirStream(
      entryBytes(dirEntry),
      codePage,
      renames,
      streamRenames,
      offsets,
      additions,
      deletions
    )
    if (rebuilt.changed) setEntryContent(dirEntry, rebuilt.data)
    finalDirBytes = rebuilt.changed ? rebuilt.data : entryBytes(dirEntry)
  }

  const projectEntry = findEntry(cfb, 'Root Entry/PROJECT')
  if (!projectEntry) {
    if (additions.length > 0) throw new ProjectWriteError('The VBA project has no PROJECT stream.')
  } else {
    const decoded = decodeText(entryBytes(projectEntry), codePage)
    const updated = updateProjectText(decoded, additions, renames, deletions)
    if (updated.changed) setEntryContent(projectEntry, encodeText(updated.text, codePage))
  }

  const wmEntry = findEntry(cfb, 'Root Entry/PROJECTwm')
  if (wmEntry && finalDirBytes) {
    const finalModules = parseDirStream(finalDirBytes, codePage).modules
    if (finalModules.length > 0) {
      setEntryContent(wmEntry, buildProjectWm(finalModules, codePage))
    } else {
      warnings.push(
        'PROJECTwm could not be synchronised because the final dir stream is unreadable.'
      )
    }
  } else if (!wmEntry && additions.length > 0) {
    warnings.push(
      'The project has no PROJECTwm stream; VBE may not list new modules until reopened.'
    )
  }

  CFB.utils.cfb_gc(cfb)
  const patched = new Uint8Array(CFB.write(cfb, { type: 'array' }) as number[])
  verifyFormDesigners(target.container, patched, project, writes, deletions)

  if (target.package && target.entryName) {
    const zip = await JSZip.loadAsync(target.package)
    if (!zip.file(target.entryName)) {
      throw new ProjectWriteError(`Package entry "${target.entryName}" not found.`)
    }
    zip.file(target.entryName, patched)
    if (target.ribbon) await applyRibbonToPackage(zip, target.ribbon, warnings)
    const bytes = await zip.generateAsync({
      type: 'uint8array',
      compression: 'DEFLATE',
      compressionOptions: { level: 6 }
    })
    return { bytes, warnings, touchedModules: writes.length + deletes.length }
  }

  if (target.ribbon) {
    throw new ProjectWriteError(
      'RibbonX só é suportado em ficheiros OOXML (não em .xls). Converta o livro para .xlsm.'
    )
  }

  return { bytes: patched, warnings, touchedModules: writes.length + deletes.length }
}
