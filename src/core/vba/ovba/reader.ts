import JSZip from 'jszip'
import * as CFB from 'cfb'
import { decompressContainer, OvbaError } from './decompress'
import { decodeText, DEFAULT_CODE_PAGE } from './codepage'
import { parseDirStream, MODULE_TYPE_DOCUMENT } from './dirStream'
import {
  moduleId,
  type ModuleKind,
  type VbaDocumentInfo,
  type VbaFormInfo,
  type VbaModule,
  type VbaProject,
  type VbaReference
} from '../model'

export class ProjectReadError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ProjectReadError'
  }
}

const IGNORED_STREAMS = new Set(['DIR', '_VBA_PROJECT', 'PROJECT', 'PROJECTWM', '_VBA_PROJECT_CUR'])

const ZIP_MAGIC = [0x50, 0x4b, 0x03, 0x04]
const CFB_MAGIC = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]
const MAX_FILE_BYTES = 200 * 1024 * 1024
const MAX_CONTAINER_BYTES = 256 * 1024 * 1024
const MAX_MODULES = 5000
const MAX_TOTAL_SOURCE_CHARS = 64 * 1024 * 1024

export interface ProjectStreamInfo {
  codePage: number
  name: string
  /** module name -> declared kind */
  kinds: Map<string, ModuleKind>
  references: VbaReference[]
  /** Order of `Document=` entries (ThisWorkbook first). */
  documentOrder: string[]
}

export interface ReadResult {
  project: VbaProject
  /** Raw container bytes (inner vbaProject.bin for OOXML, whole file for .xls). */
  vbaContainer: Uint8Array
  containerKind: 'zip' | 'cfb'
  zipEntryName?: string
  workbookBytes?: Uint8Array
  rawFile: Uint8Array
}

export function sniffContainer(buffer: Uint8Array): 'zip' | 'cfb' | 'unknown' {
  if (ZIP_MAGIC.every((byte, index) => buffer[index] === byte)) return 'zip'
  if (CFB_MAGIC.every((byte, index) => buffer[index] === byte)) return 'cfb'
  return 'unknown'
}

export function parseProjectStream(text: string): ProjectStreamInfo {
  const kinds = new Map<string, ModuleKind>()
  const references: VbaReference[] = []
  const documentOrder: string[] = []
  let codePage = DEFAULT_CODE_PAGE
  let name = 'VBAProject'

  const body = text.split(/\r?\n/)
  for (const rawLine of body) {
    const line = rawLine.trim()
    if (!line || line.startsWith('[')) continue

    const codePageMatch = /^CodePage=(\d+)/i.exec(line)
    if (codePageMatch) {
      codePage = Number(codePageMatch[1]) || DEFAULT_CODE_PAGE
      continue
    }
    const nameMatch = /^Name="?(.*?)"?$/i.exec(line)
    if (nameMatch) {
      name = nameMatch[1]
      continue
    }
    const documentMatch = /^Document=([^/]+)\/&?H?[0-9A-Fa-f]*/i.exec(line)
    if (documentMatch) {
      kinds.set(documentMatch[1], 'document')
      documentOrder.push(documentMatch[1])
      continue
    }
    const moduleMatch = /^Module=([^\s]+)/i.exec(line)
    if (moduleMatch) {
      kinds.set(moduleMatch[1], 'module')
      continue
    }
    const classMatch = /^Class=([^\s]+)/i.exec(line)
    if (classMatch) {
      kinds.set(classMatch[1], 'class')
      continue
    }
    const baseClassMatch = /^BaseClass=([^\s]+)/i.exec(line)
    if (baseClassMatch) {
      kinds.set(baseClassMatch[1], 'form')
      continue
    }
    const referenceMatch = /^Reference=\*\\?G?([^#]*)#([^#]*)#\d+#([^#]*)#([^#]*)/i.exec(line)
    if (referenceMatch) {
      references.push({
        libid: line.slice('Reference='.length),
        name: (referenceMatch[4] || referenceMatch[1] || '').trim()
      })
    }
  }

  return { codePage, name, kinds, references, documentOrder }
}

interface CfbStream {
  path: string
  name: string
  content: Uint8Array
}

function cfbStreams(container: CFB.CFB$Container): CfbStream[] {
  const result: CfbStream[] = []
  for (let index = 0; index < container.FileIndex.length; index++) {
    const entry = container.FileIndex[index]
    const path = container.FullPaths[index] ?? ''
    if (entry.type !== 2) continue
    const content = entry.content
    if (!content) continue
    const bytes = content instanceof Uint8Array ? content : new Uint8Array(content as number[])
    if (bytes.length === 0) continue
    result.push({ path, name: path.split('/').pop() ?? '', content: bytes })
  }
  return result
}

function findStream(streams: CfbStream[], wanted: string): CfbStream | undefined {
  const target = wanted.toLowerCase()
  return (
    streams.find((stream) => stream.name.toLowerCase() === target) ??
    streams.find((stream) => stream.path.toLowerCase().endsWith(`/vba/${target}`))
  )
}

function normalizedCfbPath(path: string): string {
  return path
    .split('/')
    .map((segment) =>
      segment.length > 0 && (segment.charCodeAt(0) === 0x01 || segment.charCodeAt(0) === 0x03)
        ? segment.slice(1)
        : segment
    )
    .join('/')
    .toLowerCase()
}

function formStream(
  streams: CfbStream[],
  storagePath: string,
  streamName: string
): CfbStream | undefined {
  const target = normalizedCfbPath(`${storagePath}/${streamName}`)
  return streams.find((stream) => normalizedCfbPath(stream.path) === target)
}

function readFormInfo(
  streams: CfbStream[],
  name: string,
  codePage: number
): VbaFormInfo | undefined {
  const storagePath = `Root Entry/${name}`
  const frame = formStream(streams, storagePath, 'VBFrame')
  const binary = formStream(streams, storagePath, 'f')
  if (!frame && !binary) return undefined

  const text = frame ? decodeText(frame.content, codePage) : ''
  const caption = /^\s*Caption\s*=\s*"((?:""|[^"])*)"/im.exec(text)?.[1]?.replace(/""/g, '"')
  const width = Number(/^\s*ClientWidth\s*=\s*(\d+)/im.exec(text)?.[1] ?? 0)
  const height = Number(/^\s*ClientHeight\s*=\s*(\d+)/im.exec(text)?.[1] ?? 0)
  return {
    caption,
    width: Number.isFinite(width) ? width : 0,
    height: Number.isFinite(height) ? height : 0,
    storagePath,
    hasBinaryDesigner: Boolean(binary)
  }
}

export function splitModuleSource(raw: string): { attributes: string[]; content: string } {
  const normalized = raw.replace(/\r\n/g, '\n').replace(/\r/g, '\n')
  const lines = normalized.split('\n')
  const attributes: string[] = []
  let index = 0
  while (index < lines.length) {
    const line = lines[index]
    if (/^\s*Attribute\s+VB_/i.test(line)) {
      attributes.push(line.trim())
      index++
      continue
    }
    // A blank line separates attributes from code in VBE-produced streams.
    if (attributes.length > 0 && line.trim() === '') {
      index++
      break
    }
    break
  }
  let content = lines.slice(index).join('\n')
  content = content.replace(/^\n+/, '')
  if (!content.endsWith('\n')) content += '\n'
  if (content === '\n') content = ''
  return { attributes, content }
}

function attributeValue(attributes: string[], name: string): string | undefined {
  const re = new RegExp(`^Attribute\\s+${name}\\s*=\\s*(.*)$`, 'i')
  for (const attribute of attributes) {
    const match = re.exec(attribute)
    if (match) return match[1].replace(/^"|"$/g, '').trim()
  }
  return undefined
}

function inferKind(name: string, attributes: string[], declared?: ModuleKind): ModuleKind {
  if (declared) return declared
  const base = attributeValue(attributes, 'VB_Base')
  if (base?.startsWith('"0{000208')) return 'document'
  if (attributeValue(attributes, 'VB_Customizable') === 'True') return 'form'
  if (base?.startsWith('"0{')) {
    // Class modules reference the VBA class object GUID.
    if (base.includes('{000204EF-0000-0000-C000-000000000046}')) return 'class'
    return 'document'
  }
  if (attributeValue(attributes, 'VB_PredeclaredId') === 'True') return 'class'
  const upper = name.toUpperCase()
  if (upper === 'THISWORKBOOK' || upper === 'ESTELIVRO') return 'document'
  return 'module'
}

/**
 * Locates the compressed container inside a module stream.
 * Uses the `dir` index when available; otherwise validates candidates against
 * the trailing uncompressed-size field and the shape of VBA source text.
 */
export function locateContainer(stream: Uint8Array, expectedOffset: number): number {
  if (expectedOffset >= 0 && expectedOffset < stream.length && stream[expectedOffset] === 0x01) {
    try {
      decompressContainer(stream, expectedOffset)
      return expectedOffset
    } catch {
      // fall through to scanning
    }
  }

  const declaredSize =
    stream.length >= 4
      ? (stream[stream.length - 4] |
          (stream[stream.length - 3] << 8) |
          (stream[stream.length - 2] << 16) |
          (stream[stream.length - 1] << 24)) >>>
        0
      : undefined

  let best = -1
  let bestScore = -1
  for (let index = 0; index + 3 <= stream.length; index++) {
    if (stream[index] !== 0x01) continue
    const header = stream[index + 1] | (stream[index + 2] << 8)
    if (((header >> 12) & 0x7) !== 0x3) continue
    const chunkSize = (header & 0x0fff) + 3
    if (index + chunkSize > stream.length) continue

    let score = 0
    try {
      const { data } = decompressContainer(stream, index)
      if (data.length === 0) continue
      if (typeof declaredSize === 'number' && declaredSize === data.length) score += 10
      const sample = decodeText(data.subarray(0, Math.min(2048, data.length)), DEFAULT_CODE_PAGE)
      if (
        /^\s*Attribute\s+VB_/i.test(sample) ||
        /^\s*(Option\s+\w+|['*]|Public\s+|Private\s+)/i.test(sample)
      ) {
        score += 5
      }
      let control = 0
      for (let i = 0; i < data.length && i < 4096; i++) {
        const byte = data[i]
        if (byte < 0x20 && byte !== 0x09 && byte !== 0x0a && byte !== 0x0d) control++
      }
      if (control === 0) score += 3
    } catch {
      continue
    }
    if (score > bestScore) {
      bestScore = score
      best = index
    }
  }
  return bestScore >= 3 ? best : -1
}

interface WorkbookSheetMap {
  byCodeName: Map<string, string>
  workbookCodeName?: string
}

async function readWorkbookSheetMap(zip: JSZip): Promise<WorkbookSheetMap> {
  const byCodeName = new Map<string, string>()
  const workbookFile = zip.file('xl/workbook.xml') ?? zip.file('xl/workbook.xml'.toLowerCase())
  const relsFile = zip.file('xl/_rels/workbook.xml.rels')
  if (!workbookFile) return { byCodeName }

  const workbookXml = await workbookFile.async('text')
  const workbookCodeName = /<workbookPr[^>]*codeName="([^"]+)"/i.exec(workbookXml)?.[1]

  const relTargets = new Map<string, string>()
  if (relsFile) {
    const relsXml = await relsFile.async('text')
    for (const match of relsXml.matchAll(
      /<Relationship[^>]*Id="([^"]+)"[^>]*Target="([^"]+)"[^>]*>/gi
    )) {
      relTargets.set(match[1], match[2])
    }
  }

  for (const match of workbookXml.matchAll(/<sheet[^>]*name="([^"]+)"[^>]*r:id="([^"]+)"/gi)) {
    const [, displayName, relId] = match
    let target = relTargets.get(relId)
    if (!target) continue
    if (!target.startsWith('/')) target = `/xl/${target.replace(/^\.\//, '')}`
    const entry = zip.file(target.replace(/^\//, ''))
    if (!entry) continue
    const sheetXml = await entry.async('text')
    const codeName = /<sheetPr[^>]*codeName="([^"]+)"/i.exec(sheetXml)?.[1]
    if (codeName) byCodeName.set(codeName, decodeXml(displayName))
  }

  return { byCodeName, workbookCodeName }
}

function decodeXml(value: string): string {
  return value
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
}

export async function readVbaProject(rawFile: Uint8Array, fileName: string): Promise<ReadResult> {
  if (rawFile.length > MAX_FILE_BYTES) {
    throw new ProjectReadError(
      `File is ${(rawFile.length / 1024 / 1024).toFixed(1)} MB; the supported limit is ${
        MAX_FILE_BYTES / 1024 / 1024
      } MB.`
    )
  }
  const kind = sniffContainer(rawFile)
  if (kind === 'unknown') {
    throw new ProjectReadError(
      'Unsupported file format. Open an Excel workbook (.xlsm, .xlam, .xlsb, .xls).'
    )
  }

  let vbaContainer: Uint8Array
  let zipEntryName: string | undefined
  let sheets: WorkbookSheetMap = { byCodeName: new Map() }
  let workbookBytes: Uint8Array | undefined
  let ribbon: VbaModule | undefined
  const warnings: string[] = []
  const signatures: string[] = []

  if (kind === 'zip') {
    let zip: JSZip
    try {
      zip = await JSZip.loadAsync(rawFile)
    } catch (error) {
      throw new ProjectReadError(
        `The OOXML package is invalid or encrypted: ${
          error instanceof Error ? error.message : 'unknown error'
        }`
      )
    }
    const entryName = Object.keys(zip.files).find((path) => /vbaProject\.bin$/i.test(path))
    if (!entryName) {
      throw new ProjectReadError(
        'This workbook does not contain a VBA project (it may be saved as .xlsx). Use “Save as .xlsm”.'
      )
    }
    zipEntryName = entryName
    vbaContainer = await zip.file(entryName)!.async('uint8array')
    if (vbaContainer.length > MAX_CONTAINER_BYTES) {
      throw new ProjectReadError('The VBA container exceeds the supported size limit.')
    }
    for (const path of Object.keys(zip.files)) {
      if (/vbaProjectSignature\.bin$/i.test(path) || /_xmlsignatures\/.*\.sigs$/i.test(path)) {
        signatures.push(path)
      }
    }
    sheets = await readWorkbookSheetMap(zip)

    const ribbonFile = zip.file('customUI/customUI.xml') ?? zip.file('customUI/customUI14.xml')
    if (ribbonFile) {
      ribbon = {
        id: 'ribbon:customui',
        name: 'customUI.xml',
        streamName: 'customUI.xml',
        kind: 'ribbon',
        content: await ribbonFile.async('text'),
        attributes: [],
        codePage: DEFAULT_CODE_PAGE,
        displayName: 'Ribbon Customization',
        sourceStreamPath: ribbonFile.name
      }
    }

    const workbookEntry = zip.file('xl/workbook.xml')
    if (workbookEntry) workbookBytes = new Uint8Array(await workbookEntry.async('uint8array'))
  } else {
    vbaContainer = rawFile
    warnings.push(
      'VBA projects inside legacy .xls files are read in place; forms may be read-only.'
    )
  }

  let container: CFB.CFB$Container
  try {
    container = CFB.read(vbaContainer, { type: 'array' })
  } catch (error) {
    throw new ProjectReadError(
      `The VBA compound file is malformed: ${
        error instanceof Error ? error.message : 'unknown error'
      }`
    )
  }
  const streams = cfbStreams(container)
  const projectStream = findStream(streams, 'PROJECT')

  let projectInfo: ProjectStreamInfo = {
    codePage: DEFAULT_CODE_PAGE,
    name: 'VBAProject',
    kinds: new Map(),
    references: [],
    documentOrder: []
  }

  if (projectStream) {
    const firstPass = decodeText(projectStream.content, DEFAULT_CODE_PAGE)
    const declared = /CodePage=(\d+)/i.exec(firstPass)?.[1]
    const codePage = declared ? Number(declared) : DEFAULT_CODE_PAGE
    const text =
      codePage === DEFAULT_CODE_PAGE ? firstPass : decodeText(projectStream.content, codePage)
    projectInfo = parseProjectStream(text)
    projectInfo.codePage = codePage
  } else {
    warnings.push('PROJECT stream missing: module metadata is reconstructed from the VBA storage.')
  }

  const codePage = projectInfo.codePage

  const dirStream = findStream(streams, 'dir')
  const dirInfo = dirStream ? parseDirStream(dirStream.content, codePage) : { modules: [] }
  if (!dirStream) warnings.push('dir stream missing: module index rebuilt by scanning streams.')

  const modules: VbaModule[] = []
  const usedStreams = new Set<string>()

  const decodeModule = (stream: CfbStream, offset: number): string | null => {
    const located = locateContainer(stream.content, offset)
    if (located === -1) return null
    try {
      const { data } = decompressContainer(stream.content, located)
      const decoded = decodeText(data, codePage)
      // Some third-party generators write UTF-8 into a project declared as
      // cp1252. Detect the classic mojibake signature and prefer UTF-8 when it
      // decodes cleanly; Excel-compatible files keep the declared code page.
      if (codePage !== 65001) {
        const mojibake = (decoded.match(/[ÃÂ][\u0080-\u00BF€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—™š›œžŸ]/g) ?? [])
          .length
        if (mojibake >= 2) {
          const utf8 = decodeText(data, 65001)
          if (!utf8.includes('\uFFFD')) {
            warnings.push(
              `Module ${stream.name}: UTF-8 content in a code page ${codePage} project (decoded as UTF-8).`
            )
            return utf8
          }
        }
      }
      return decoded
    } catch (error) {
      warnings.push(
        `Module ${stream.name}: ${error instanceof Error ? error.message : 'decompression failed'}`
      )
      return null
    }
  }

  for (const record of dirInfo.modules) {
    const stream = findStream(streams, record.streamName) ?? findStream(streams, record.name)
    if (!stream) {
      warnings.push(`Module ${record.name} has no stream in the VBA storage (skipped).`)
      continue
    }
    usedStreams.add(stream.path)
    const raw = decodeModule(stream, record.textOffset)
    if (raw === null) {
      warnings.push(`Module ${record.name} could not be decompressed (skipped).`)
      continue
    }
    const { attributes, content } = splitModuleSource(raw)
    const declared = projectInfo.kinds.get(record.name)
    const kind = inferKind(
      record.name,
      attributes,
      declared ?? (record.typeFlag === MODULE_TYPE_DOCUMENT ? 'document' : undefined)
    )
    const name = attributeValue(attributes, 'VB_Name') || record.name
    const displayName =
      kind === 'document'
        ? record.name.toUpperCase() === (sheets.workbookCodeName ?? '').toUpperCase()
          ? 'ThisWorkbook'
          : sheets.byCodeName.get(record.name)
        : kind === 'form'
          ? record.docString || undefined
          : undefined
    const form =
      kind === 'form'
        ? readFormInfo(streams, record.streamName || record.name, codePage)
        : undefined
    if (kind === 'form' && !form) {
      warnings.push(
        `Formulário ${record.name}: o designer (VBFrame/f) não foi encontrado; o código continua editável.`
      )
    } else if (form && !form.hasBinaryDesigner) {
      warnings.push(
        `Formulário ${record.name}: o stream binário de controlos (f) não existe; o designer pode estar incompleto.`
      )
    }

    modules.push({
      id: moduleId(kind, name),
      name,
      streamName: record.streamName || record.name,
      kind,
      content,
      attributes,
      displayName,
      sourceStreamPath: stream.path,
      textOffset: record.textOffset >= 0 ? record.textOffset : locateContainer(stream.content, -1),
      codePage,
      docString: record.docString,
      form,
      readOnly: record.readOnly
    })
  }

  // Streams present in the storage but missing from the index (older/malformed
  // files): recover them so no code is silently lost.
  for (const stream of streams) {
    const inVbaStorage =
      /\/vba\//i.test(stream.path) || stream.path.toLowerCase().startsWith('vba/')
    if (!inVbaStorage || usedStreams.has(stream.path)) continue
    const upper = stream.name.toUpperCase()
    if (IGNORED_STREAMS.has(upper) || upper.startsWith('__SRP')) continue
    if (stream.name.startsWith('\x01') || stream.name.startsWith('\x03')) continue

    const raw = decodeModule(stream, -1)
    if (raw === null) continue
    const { attributes, content } = splitModuleSource(raw)
    if (
      !/Attribute\s+VB_Name/i.test(raw) &&
      !/^(Option|Sub|Function|Private|Public)/im.test(content)
    ) {
      continue
    }
    const name = attributeValue(attributes, 'VB_Name') || stream.name
    if (modules.some((item) => item.name.toLowerCase() === name.toLowerCase())) continue
    const kind = inferKind(name, attributes, projectInfo.kinds.get(name))
    const form = kind === 'form' ? readFormInfo(streams, stream.name, codePage) : undefined
    modules.push({
      id: moduleId(kind, name),
      name,
      streamName: stream.name,
      kind,
      content,
      attributes,
      sourceStreamPath: stream.path,
      textOffset: locateContainer(stream.content, -1),
      codePage,
      form
    })
    warnings.push(`Module ${name} was recovered by scanning the storage (not in the index).`)
  }

  if (modules.length > MAX_MODULES) {
    throw new ProjectReadError(`Project contains more than ${MAX_MODULES} modules.`)
  }
  const totalSourceChars = modules.reduce((total, module) => total + module.content.length, 0)
  if (totalSourceChars > MAX_TOTAL_SOURCE_CHARS) {
    throw new ProjectReadError(
      `Project source exceeds the supported ${MAX_TOTAL_SOURCE_CHARS / 1024 / 1024} MB limit.`
    )
  }

  const documents: VbaDocumentInfo[] = modules
    .filter((item) => item.kind === 'document')
    .map((item) => ({
      moduleId: item.id,
      codeName: item.name,
      displayName: item.displayName || item.name
    }))

  const fallbackName = fileName
    .replace(/\.(xlsm|xlam|xlsb|xls)$/i, '')
    .split(/[\\/]/)
    .pop()!
  const project: VbaProject = {
    id: `project:${fallbackName}`,
    name: projectInfo.name && projectInfo.name !== 'VBAProject' ? projectInfo.name : fallbackName,
    fileName: fileName.split(/[\\/]/).pop() || fileName,
    codePage,
    workbookName: sheets.workbookCodeName || documents[0]?.codeName || 'ThisWorkbook',
    modules,
    references: projectInfo.references,
    documents,
    ribbon,
    signatures,
    warnings
  }

  return {
    project,
    vbaContainer,
    containerKind: kind,
    zipEntryName,
    workbookBytes,
    rawFile
  }
}

export function isOvbaError(error: unknown): error is OvbaError {
  return error instanceof OvbaError
}
