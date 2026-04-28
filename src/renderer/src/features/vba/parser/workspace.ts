import JSZip from 'jszip'
import * as CFB from 'cfb'
import { extractVbaFromBuffer } from './parser'
import type { FileSession, VbaDocument, VbaDocumentMeta, VbaNodeType, VbaProject } from '../types'

export async function parseOfficeFileMain(
  buffer: Uint8Array,
  fileName: string
): Promise<FileSession> {
  const vbaModules = await extractVbaFromBuffer(buffer)

  const documents: Record<string, VbaDocument> = {}
  const modules: VbaDocumentMeta[] = []
  const classes: VbaDocumentMeta[] = []
  const forms: VbaDocumentMeta[] = []
  const excelObjects: VbaDocumentMeta[] = []
  let ribbon: VbaDocumentMeta | undefined

  for (const mod of vbaModules) {
    const id = `${mod.type}-${mod.name}`
    const meta: VbaDocumentMeta = {
      id,
      name: mod.name,
      displayName: mod.displayName,
      type: mod.type as VbaNodeType,
      path: `${mod.type}/${mod.name}`,
      lazy: false,
      sourceStreamPath: mod.sourceStreamPath,
      attributeBlock: mod.attributeBlock
    }

    if (mod.type === 'module') modules.push(meta)
    else if (mod.type === 'class') classes.push(meta)
    else if (mod.type === 'form') forms.push(meta)
    else if (mod.type === 'excel') excelObjects.push(meta)
    else if (mod.type === 'ribbon') ribbon = meta

    documents[id] = {
      ...meta,
      content: mod.content,
      version: 1,
      updatedAt: Date.now()
    }
  }

  const baseName = fileName.split(/[\\/]/).pop() || 'Untitled'
  const projectName = baseName.replace(/\.(xlsm|xlam|xlsb|xls)$/i, '')

  const project: VbaProject = {
    id: `project-${projectName}`,
    name: projectName,
    sourceFileName: baseName,
    workbookName: projectName,
    modules,
    classes,
    forms,
    excelObjects,
    ribbon
  }

  return { project, documents, filePath: fileName, backups: [] }
}

export async function saveOfficeFileMain(
  session: FileSession,
  sourceBuffer: Uint8Array
): Promise<Uint8Array> {
  const changedDocuments = Object.values(session.documents).filter(
    (document) => document.version > 1
  )
  if (changedDocuments.length === 0) {
    return sourceBuffer
  }

  // Removido o bloqueio para novos objetos (missingSource)
  // Tentaremos salvá-los e atualizar o PROJECT stream

  return await writeDocumentsToOfficeBuffer(sourceBuffer, changedDocuments)
}

async function writeDocumentsToOfficeBuffer(
  sourceBuffer: Uint8Array,
  documents: VbaDocument[]
): Promise<Uint8Array> {
  try {
    const zip = await JSZip.loadAsync(sourceBuffer)
    const vbaProjectFile = zip.file('xl/vbaProject.bin') || zip.file('vbaProject.bin')

    if (!vbaProjectFile) {
      throw new Error('Embedded VBA project was not found in the workbook package.')
    }

    const vbaProjectBuffer = await vbaProjectFile.async('uint8array')
    const updatedProject = writeDocumentsToCfbBuffer(vbaProjectBuffer, documents)

    zip.file(vbaProjectFile.name, updatedProject)

    return await zip.generateAsync({ type: 'uint8array' })
  } catch {
    return writeDocumentsToCfbBuffer(sourceBuffer, documents)
  }
}

function writeDocumentsToCfbBuffer(sourceBuffer: Uint8Array, documents: VbaDocument[]): Uint8Array {
  const cfb = CFB.read(sourceBuffer, { type: 'array' })

  // 1. Atualizar o arquivo PROJECT para incluir novos objetos e referências
  updateProjectStream(cfb, documents)

  for (const document of documents) {
    let streamPath = document.sourceStreamPath

    // Se não tem streamPath (novo objeto), tenta inferir ou criar no VBA/
    if (!streamPath) {
      streamPath = `VBA/${document.name}`
    }

    let entry = findEntry(cfb, streamPath)

    if (!entry) {
      // Se não existe, tentamos adicionar a entrada se a biblioteca permitir
      try {
        if (CFB.utils && (CFB.utils as any).cfb_add) {
          entry = (CFB.utils as any).cfb_add(cfb, streamPath, { type: 2 })
        }
      } catch (e) {
        console.warn(`Could not create new stream for ${document.name}:`, e)
      }
    }

    if (entry) {
      const nextSource = buildModuleSource(document)
      const compressedStream = compressVba(nextSource)

      // Atualiza o conteúdo e o tamanho no container CFB
      entry.content = Array.from(compressedStream)
      entry.size = compressedStream.length
    }
  }

  return new Uint8Array(CFB.write(cfb, { type: 'array' }) as number[])
}

function updateProjectStream(cfb: CFB.CFB$Container, documents: VbaDocument[]): void {
  const projectEntry = findEntry(cfb, 'PROJECT')
  if (!projectEntry || !projectEntry.content) return

  const decoder = new TextDecoder('windows-1252')
  let text = decoder.decode(new Uint8Array(projectEntry.content as number[]))
  let modified = false

  for (const doc of documents) {
    if (!text.includes(doc.name)) {
      const line =
        doc.type === 'module'
          ? `Module=${doc.name}`
          : doc.type === 'class'
            ? `Class=${doc.name}`
            : doc.type === 'form'
              ? `BaseClass=${doc.name}`
              : `Document=${doc.name}/&H00000000`

      text += `\r\n${line}`
      modified = true
    }
  }

  if (modified) {
    const encoded = encodeWindows1252(text)
    projectEntry.content = Array.from(encoded)
    projectEntry.size = encoded.length
  }
}


function findEntry(cfb: CFB.CFB$Container, streamPath: string): CFB.CFB$Entry | null {
  const direct = CFB.find(cfb, streamPath)
  if (direct) {
    return direct
  }

  const normalizedTarget = streamPath.toUpperCase()
  const index = cfb.FullPaths.findIndex((fullPath) =>
    fullPath.toUpperCase().endsWith(normalizedTarget)
  )
  return index >= 0 ? cfb.FileIndex[index] : null
}

function buildModuleSource(document: VbaDocument): Uint8Array {
  const parts: string[] = []
  const attributeBlock = normalizeLineEndings(document.attributeBlock ?? '')
  const content = normalizeLineEndings(document.content)

  if (attributeBlock) {
    parts.push(attributeBlock)
  }

  if (content) {
    parts.push(content)
  }

  const sourceText = `${parts.join('\r\n\r\n')}\r\n`
  return encodeWindows1252(sourceText)
}

function normalizeLineEndings(value: string): string {
  return value.replace(/\r?\n/g, '\r\n').trim()
}

/**
 * Implementação simplificada do compressor MS-OVBA.
 * Para manter a compatibilidade e simplicidade, usamos chunks não-comprimidos (4096 bytes)
 * e chunks comprimidos com tokens literais para o remanescente.
 */
function compressVba(source: Uint8Array): Uint8Array {
  const result: number[] = [0x01] // Signature byte

  let offset = 0
  while (offset < source.length) {
    const chunkData = source.subarray(offset, Math.min(offset + 4096, source.length))
    offset += chunkData.length

    if (chunkData.length === 4096) {
      // Chunk Não Comprimido (Deve ter exatamente 4096 bytes)
      const chunkSize = 4096 + 2
      const headerValue = (0x3 << 12) | (chunkSize - 3) // flag comprimido=0, reserved=3
      result.push(headerValue & 0xff, (headerValue >> 8) & 0xff)
      for (let i = 0; i < 4096; i++) {
        result.push(chunkData[i])
      }
    } else {
      // Chunk Comprimido (Usando apenas tokens literais para simplicidade)
      // Cada flag byte cobre 8 tokens (8 bytes de dados literais)
      const flagCount = Math.ceil(chunkData.length / 8)
      const chunkSize = 2 + flagCount + chunkData.length
      const headerValue = (1 << 15) | (3 << 12) | (chunkSize - 3) // flag comprimido=1, reserved=3
      
      result.push(headerValue & 0xff, (headerValue >> 8) & 0xff)

      for (let i = 0; i < chunkData.length; i += 8) {
        result.push(0x00) // Flag byte: todos os 8 bits em 0 (literal)
        for (let j = 0; j < 8; j++) {
          if (i + j < chunkData.length) {
            result.push(chunkData[i + j])
          }
        }
      }
    }
  }

  return new Uint8Array(result)
}

function encodeWindows1252(value: string): Uint8Array {
  const bytes = new Uint8Array(value.length)

  for (let index = 0; index < value.length; index += 1) {
    const codePoint = value.charCodeAt(index)

    if (codePoint <= 0x7f || (codePoint >= 0xa0 && codePoint <= 0xff)) {
      bytes[index] = codePoint
      continue
    }

    const mapped = WINDOWS_1252_REVERSE_MAP.get(codePoint)
    if (mapped !== undefined) {
      bytes[index] = mapped
      continue
    }

    bytes[index] = 0x3f
  }

  return bytes
}

const WINDOWS_1252_REVERSE_MAP = new Map<number, number>([
  [0x20ac, 0x80],
  [0x201a, 0x82],
  [0x0192, 0x83],
  [0x201e, 0x84],
  [0x2026, 0x85],
  [0x2020, 0x86],
  [0x2021, 0x87],
  [0x02c6, 0x88],
  [0x2030, 0x89],
  [0x0160, 0x8a],
  [0x2039, 0x8b],
  [0x0152, 0x8c],
  [0x017d, 0x8e],
  [0x2018, 0x91],
  [0x2019, 0x92],
  [0x201c, 0x93],
  [0x201d, 0x94],
  [0x2022, 0x95],
  [0x2013, 0x96],
  [0x2014, 0x97],
  [0x02dc, 0x98],
  [0x2122, 0x99],
  [0x0161, 0x9a],
  [0x203a, 0x9b],
  [0x0153, 0x9c],
  [0x017e, 0x9e],
  [0x0178, 0x9f]
])
