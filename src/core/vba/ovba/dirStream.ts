/**
 * Parser for the VBA `dir` stream ([MS-OVBA] 2.3.4.2).
 *
 * The `dir` stream is the authoritative index of the project: it maps each
 * module to its exact stream name, its `TextOffset` (start of the compressed
 * container inside the module stream), its document string and module type.
 *
 * Relying on this index removes the need for the heuristic byte scanning used
 * by the previous implementation, which produced binary garbage on real files.
 *
 * Only the MODULE records are decoded; the surrounding project-information and
 * reference records have irregular layouts and are skipped by scanning for the
 * unambiguous `MODULENAME` (0x0019) record id.
 */

import { decompressContainer } from './decompress'
import { decodeText } from './codepage'

export const MODULE_TYPE_PROCEDURAL = 0x21
export const MODULE_TYPE_DOCUMENT = 0x22

export interface DirModuleRecord {
  name: string
  streamName: string
  docString: string
  /** Byte offset of the CompressedContainer inside the module stream. */
  textOffset: number
  /** 0x21 procedural module, 0x22 document module. */
  typeFlag: number
  readOnly: boolean
  isPrivate: boolean
  helpContext: number
  /** Byte range of this record inside the decompressed `dir` stream. */
  start: number
  end: number
}

export interface DirStreamInfo {
  modules: DirModuleRecord[]
  codePage?: number
  projectName?: string
}

const ID_MODULE_NAME = 0x0019
const ID_MODULE_NAME_UNICODE = 0x0047
const ID_MODULE_STREAM_NAME = 0x001a
const ID_MODULE_STREAM_NAME_UNICODE = 0x0032
const ID_MODULE_DOC_STRING = 0x001c
const ID_MODULE_DOC_STRING_UNICODE = 0x0048
const ID_MODULE_OFFSET = 0x0031
const ID_MODULE_HELP_CONTEXT = 0x001e
const ID_MODULE_COOKIE = 0x002c
const ID_MODULE_READ_ONLY = 0x0025
const ID_MODULE_PRIVATE = 0x0028
const ID_MODULE_TYPE = 0x0021
const ID_MODULE_TYPE_DOC = 0x0022
const ID_MODULE_TERMINATOR = 0x002b
const ID_PROJECT_CODEPAGE = 0x0003
const ID_PROJECT_NAME = 0x0004

class Cursor {
  constructor(
    private readonly bytes: Uint8Array,
    public pos: number
  ) {}

  get remaining(): number {
    return this.bytes.length - this.pos
  }

  u16(): number {
    if (this.pos + 2 > this.bytes.length) throw new Error('truncated')
    const value = this.bytes[this.pos] | (this.bytes[this.pos + 1] << 8)
    this.pos += 2
    return value
  }

  u32(): number {
    if (this.pos + 4 > this.bytes.length) throw new Error('truncated')
    const value =
      (this.bytes[this.pos] |
        (this.bytes[this.pos + 1] << 8) |
        (this.bytes[this.pos + 2] << 16) |
        (this.bytes[this.pos + 3] << 24)) >>>
      0
    this.pos += 4
    return value
  }

  take(length: number): Uint8Array {
    if (this.pos + length > this.bytes.length) throw new Error('truncated')
    const slice = this.bytes.subarray(this.pos, this.pos + length)
    this.pos += length
    return slice
  }

  peekId(): number {
    if (this.pos + 2 > this.bytes.length) return -1
    return this.bytes[this.pos] | (this.bytes[this.pos + 1] << 8)
  }
}

function recordString(data: Uint8Array): string {
  let end = data.length
  while (end > 0 && data[end - 1] === 0) end--
  return decodeText(data.subarray(0, end))
}

function readString(cursor: Cursor): string {
  const size = cursor.u32()
  return recordString(cursor.take(size))
}

function skipRecord(cursor: Cursor, expectedId?: number): number | null {
  const id = cursor.peekId()
  if (expectedId !== undefined && id !== expectedId) return id
  cursor.u16()
  const size = cursor.u32()
  cursor.take(size)
  return id
}

function parseModuleRecord(bytes: Uint8Array, start: number): DirModuleRecord | null {
  const cursor = new Cursor(bytes, start)
  try {
    if (cursor.u16() !== ID_MODULE_NAME) return null
    const name = readString(cursor)
    if (!/^[A-Za-z][A-Za-z0-9_\u00C0-\uFFFF]{0,30}$/.test(name)) return null

    let streamName = name
    let docString = ''
    let textOffset = -1
    let typeFlag = MODULE_TYPE_PROCEDURAL
    let readOnly = false
    let isPrivate = false
    let helpContext = 0

    if (cursor.peekId() === ID_MODULE_NAME_UNICODE) skipRecord(cursor)

    if (cursor.peekId() === ID_MODULE_STREAM_NAME) {
      cursor.u16()
      streamName = readString(cursor)
      // Reserved field carrying the id of the unicode variant (0x0032).
      if (cursor.peekId() === ID_MODULE_STREAM_NAME_UNICODE) {
        cursor.u16()
        cursor.take(cursor.u32())
      }
    }

    if (cursor.peekId() === ID_MODULE_DOC_STRING) {
      cursor.u16()
      docString = readString(cursor)
      if (cursor.peekId() === ID_MODULE_DOC_STRING_UNICODE) {
        cursor.u16()
        cursor.take(cursor.u32())
      }
    }

    if (cursor.peekId() === ID_MODULE_OFFSET) {
      cursor.u16()
      if (cursor.u32() !== 4) return null
      textOffset = cursor.u32()
    }

    if (cursor.peekId() === ID_MODULE_HELP_CONTEXT) {
      cursor.u16()
      cursor.u32()
      helpContext = cursor.u32()
    }

    if (cursor.peekId() === ID_MODULE_COOKIE) {
      cursor.u16()
      cursor.u32()
      cursor.u16()
    }

    const typeId = cursor.peekId()
    if (typeId === ID_MODULE_TYPE || typeId === ID_MODULE_TYPE_DOC) {
      typeFlag = cursor.u16()
      cursor.u32()
    }

    if (cursor.peekId() === ID_MODULE_READ_ONLY) {
      cursor.u16()
      cursor.u32()
      readOnly = true
    }

    if (cursor.peekId() === ID_MODULE_PRIVATE) {
      cursor.u16()
      cursor.u32()
      isPrivate = true
    }

    if (cursor.peekId() === ID_MODULE_TERMINATOR) {
      cursor.u16()
      cursor.u32()
    }

    return {
      name,
      streamName,
      docString,
      textOffset,
      typeFlag,
      readOnly,
      isPrivate,
      helpContext,
      start,
      end: cursor.pos
    }
  } catch {
    return null
  }
}

function readProjectHeader(bytes: Uint8Array): { codePage?: number; projectName?: string } {
  // PROJECTSYSKIND (0x0001, size 4) then optional 0x004A, then LCID...
  // Codepage and name records have the regular (id, size, data) layout.
  let codePage: number | undefined
  let projectName: string | undefined
  let pos = 0
  while (pos + 6 <= bytes.length && pos < 512) {
    const id = bytes[pos] | (bytes[pos + 1] << 8)
    const size =
      (bytes[pos + 2] | (bytes[pos + 3] << 8) | (bytes[pos + 4] << 16) | (bytes[pos + 5] << 24)) >>>
      0
    const dataStart = pos + 6
    if (id === ID_MODULE_NAME) break
    if (size > 4096 || dataStart + size > bytes.length) break
    const data = bytes.subarray(dataStart, dataStart + size)
    if (id === ID_PROJECT_CODEPAGE && size >= 2) {
      codePage = data[0] | (data[1] << 8)
    }
    if (id === ID_PROJECT_NAME) projectName = recordString(data)
    pos = dataStart + size
  }
  return { codePage, projectName }
}

/**
 * Parses the `dir` stream. `rawBytes` may be the compressed container (starts
 * with 0x01) or already decompressed data.
 */
export function parseDirStream(rawBytes: Uint8Array, fallbackCodePage = 1252): DirStreamInfo {
  let bytes = rawBytes
  if (bytes.length > 0 && bytes[0] === 0x01) {
    bytes = decompressContainer(bytes).data
  }

  const { codePage, projectName } = readProjectHeader(bytes)
  const modules: DirModuleRecord[] = []

  let pos = 0
  while (pos + 8 <= bytes.length) {
    if (bytes[pos] !== 0x19 || bytes[pos + 1] !== 0x00) {
      pos++
      continue
    }
    const record = parseModuleRecord(bytes, pos)
    if (!record) {
      pos++
      continue
    }
    modules.push(record)
    pos = Math.max(record.end, pos + 2)
  }

  return { modules, codePage: codePage || fallbackCodePage, projectName }
}
