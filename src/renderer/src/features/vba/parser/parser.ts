import JSZip from 'jszip'
import * as CFB from 'cfb'
import { decompressVba } from './decompressor'

export interface VbaModule {
  name: string
  displayName?: string
  content: string
  type: 'module' | 'class' | 'form' | 'excel' | 'ribbon'
  sourceStreamPath?: string
  attributeBlock?: string
}

const IGNORE_STREAMS = ['DIR', '_VBA_PROJECT', 'PROJECT', 'PROJECTWM']
// const utf8Decoder = new TextDecoder('utf-8', { fatal: true })
const windows1252Decoder = new TextDecoder('windows-1252')

interface ProjectMetadata {
  typeByName: Map<string, Exclude<VbaModule['type'], 'ribbon'>>
  displayNameByName: Map<string, string>
  excelCodeNames: string[] // Ordem exata dos documentos no PROJECT
}

export async function extractVbaFromBuffer(buffer: Uint8Array): Promise<VbaModule[]> {
  let vbaBin: Uint8Array | undefined
  const results: VbaModule[] = []
  let workbookSheetNames = new Map<string, string>()

  // 1. Tentar extrair do ZIP (OpenXML: .xlsm, .xlam)
  try {
    const zip = await JSZip.loadAsync(buffer)

    const file = zip.file('xl/vbaProject.bin') || zip.file('vbaProject.bin')
    if (file) {
      vbaBin = await file.async('uint8array')
    }

    const workbookFile = zip.file('xl/workbook.xml')
    if (workbookFile) {
      const workbookXml = await workbookFile.async('text')
      workbookSheetNames = parseWorkbookSheetNames(workbookXml)
    }

    // 1.1 Ribbon
    const ribbonFile = zip.file('customUI/customUI.xml') || zip.file('customUI/customUI14.xml')
    if (ribbonFile) {
      const xml = await ribbonFile.async('text')
      results.push({
        name: 'Ribbon',
        displayName: 'Ribbon Customization',
        content: xml,
        type: 'ribbon'
      })
    }
  } catch {
    // Fallback para binário direto (.xls)
    vbaBin = buffer
  }

  if (!vbaBin) {
    throw new Error('Projeto VBA não encontrado.')
  }

  // 2. Ler container CFB (OLE)
  const container = CFB.read(vbaBin, { type: 'array' })
  const projectMetadata = parseProjectMetadata(container, workbookSheetNames)

  // 3. Filtrar streams dentro da pasta VBA/ e ignorar internos
  const vbaFiles = container.FileIndex.filter((f) => {
    const isVbaStream =
      f.name.startsWith('VBA/') || f.name.includes('/VBA/') || !f.name.includes('/')
    const hasContent = f.content && f.content.length > 0
    const streamName = f.name.split('/').pop() || ''
    const isInternal =
      IGNORE_STREAMS.includes(streamName.toUpperCase()) || streamName.startsWith('__')

    return isVbaStream && hasContent && !isInternal
  })

  // 4. Processar streams
  const modules = await Promise.all(
    vbaFiles.map(async (file) => {
      const streamName = file.name.split('/').pop() || ''

      try {
        const streamBuffer = new Uint8Array(file.content as number[] | Uint8Array)
        const startOffset = findCompressedOffset(streamBuffer)
        if (startOffset === -1) return null

        const decompressed = decompressVba(streamBuffer.slice(startOffset))
        const contentRaw = decodeVbaText(decompressed)

        const { attributeBlock, code } = splitAttributeBlock(contentRaw)
        const content = cleanCode(code)

        const type = inferType(streamName, contentRaw, projectMetadata)
        // Manter objetos do Excel (Planilhas, ThisWorkbook) mesmo vazios para mostrar a estrutura
        if (!content && type !== 'excel') return null

        return {
          name: streamName,
          displayName: projectMetadata.displayNameByName.get(streamName),
          content,
          type,
          sourceStreamPath: file.name,
          attributeBlock
        } as VbaModule
      } catch {
        return null
      }
    })
  )

  const foundModules = modules.filter(Boolean) as VbaModule[]
  const foundNames = new Set(foundModules.map((m) => m.name.toUpperCase()))

  // 5. Adicionar planilhas que não têm stream de VBA (ainda)
  // Usamos os codeNames encontrados no PROJECT que ainda não foram processados
  for (const codeName of projectMetadata.excelCodeNames) {
    if (!foundNames.has(codeName.toUpperCase())) {
      foundModules.push({
        name: codeName,
        displayName: projectMetadata.displayNameByName.get(codeName),
        content: 'Option Explicit\n',
        type: 'excel'
      })
    }
  }

  return [...results, ...foundModules]
}

function decodeVbaText(buffer: Uint8Array): string {
  if (buffer.length >= 2) {
    const view = new DataView(buffer.buffer, buffer.byteOffset, buffer.byteLength)
    const bom = view.getUint16(0, true)
    if (bom === 0xfeff || bom === 0xfffe) {
      return new TextDecoder('utf-16le').decode(buffer)
    }
  }

  try {
    return windows1252Decoder.decode(buffer)
  } catch {
    return new TextDecoder('iso-8859-1').decode(buffer)
  }
}

function splitAttributeBlock(raw: string): { attributeBlock: string; code: string } {
  const normalized = raw.replace(/\r\n/g, '\n')
  const lines = normalized.split('\n')
  const attributes: string[] = []
  let index = 0

  while (index < lines.length) {
    const line = lines[index]
    if (/^Attribute\s+/i.test(line)) {
      attributes.push(line)
      index += 1
      continue
    }
    break
  }

  return {
    attributeBlock: attributes.join('\r\n'),
    code: lines.slice(index).join('\n')
  }
}

/**
 * Localiza o início do stream comprimido MS-OVBA (Assinatura 0x01)
 */
function findCompressedOffset(buffer: Uint8Array): number {
  let pos = 0
  while ((pos = buffer.indexOf(0x01, pos)) !== -1) {
    if (pos + 2 < buffer.length) {
      const view = new DataView(buffer.buffer, buffer.byteOffset, buffer.byteLength)
      const header = view.getUint16(pos + 1, true)
      // Bits 12-14 devem ser 0b011 (3)
      if (((header >> 12) & 0x07) === 3) return pos
    }
    pos++
  }
  return -1
}

/**
 * Remove atributos do VBA (Attribute VB_...) que não interessam ao utilizador final
 */
function cleanCode(raw: string): string {
  return raw
    .split('\r\n')
    .filter((line) => !line.startsWith('Attribute '))
    .join('\n')
    .trim()
}

/**
 * Inferência de tipos baseada em assinaturas de atributos e nomes comuns
 */
function inferType(
  name: string,
  contentRaw: string,
  projectMetadata: ProjectMetadata
): VbaModule['type'] {
  const upper = name.toUpperCase()

  // 1. Extrair metadados do PROJECT stream (se disponível)
  const projectType = projectMetadata.typeByName.get(name)
  if (projectType) {
    return projectType
  }

  // 2. Identificar corretamente por atributos
  // UserForm
  if (/VB_Customizable\s*=\s*True/i.test(contentRaw)) {
    return 'form'
  }

  // Excel Object (Document)
  if (
    /VB_Exposed\s*=\s*True/i.test(contentRaw) ||
    /VB_PredeclaredId\s*=\s*True/i.test(contentRaw) ||
    upper === 'THISWORKBOOK' ||
    upper === 'ESTELIVRO' ||
    upper.startsWith('SHEET') ||
    upper.startsWith('FOLHA') ||
    upper.startsWith('PLANILHA') ||
    upper.startsWith('PLAN')
  ) {
    return 'excel'
  }

  // Class Module
  if (/VB_Base\s*=\s*"0\{/i.test(contentRaw) || /VERSION\s+1\.0\s+CLASS/i.test(contentRaw)) {
    return 'class'
  }

  // Caso contrário -> Standard Module
  return 'module'
}

function parseProjectMetadata(
  container: CFB.CFB$Container,
  workbookSheetNames: Map<string, string>
): ProjectMetadata {
  const projectEntry = container.FileIndex.find(
    (f) => f.name.toUpperCase() === 'PROJECT' || f.name.toUpperCase().endsWith('/PROJECT')
  )

  if (!projectEntry?.content) {
    return {
      typeByName: new Map(),
      displayNameByName: workbookSheetNames
    }
  }

  const projectText = windows1252Decoder.decode(
    new Uint8Array(projectEntry.content as number[] | Uint8Array)
  )
  const typeByName = new Map<string, Exclude<VbaModule['type'], 'ribbon'>>()
  const excelCodeNames: string[] = []
  const displayNameByName = new Map<string, string>()

  // Extrair nomes de exibição das planilhas (excluindo a entrada especial do workbook)
  const sheetDisplayNames: string[] = []
  for (const [key, value] of workbookSheetNames.entries()) {
    if (key !== '__WORKBOOK__') {
      sheetDisplayNames.push(value)
    }
  }

  // O nome de exibição do Workbook deve ser o valor da chave __WORKBOOK__
  const workbookDisplayName = workbookSheetNames.get('__WORKBOOK__') || 'ThisWorkbook'

  let excelObjIndex = 0
  for (const rawLine of projectText.split(/\r?\n/)) {
    const line = rawLine.trim()

    if (line.startsWith('Document=')) {
      const value = line.slice('Document='.length).split('/')[0]
      if (value) {
        typeByName.set(value, 'excel')
        excelCodeNames.push(value)

        if (excelObjIndex === 0) {
          // O primeiro costuma ser o ThisWorkbook
          displayNameByName.set(value, workbookDisplayName)
        } else {
          // Os seguintes são as planilhas
          const dName = sheetDisplayNames[excelObjIndex - 1]
          if (dName) {
            displayNameByName.set(value, dName)
          }
        }
        excelObjIndex++
      }
      continue
    }

    if (line.startsWith('BaseClass=')) {
      const value = line.slice('BaseClass='.length)
      if (value) {
        typeByName.set(value, 'form')
      }
      continue
    }

    if (line.startsWith('Class=')) {
      const value = line.slice('Class='.length)
      if (value) {
        typeByName.set(value, 'class')
      }
      continue
    }

    if (line.startsWith('Module=')) {
      const value = line.slice('Module='.length)
      if (value) {
        typeByName.set(value, 'module')
      }
    }
  }

  return { typeByName, displayNameByName, excelCodeNames }
}

function parseWorkbookSheetNames(workbookXml: string): Map<string, string> {
  const names = new Map<string, string>()
  const normalizedXml = workbookXml
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')

  const workbookCodeNameMatch = normalizedXml.match(/<workbookPr[^>]*codeName="([^"]+)"/i)
  if (workbookCodeNameMatch) {
    names.set('__WORKBOOK__', workbookCodeNameMatch[1])
  }

  const relOrder: string[] = []
  const sheetRegex = /<sheet\b[^>]*name="([^"]+)"/gi
  const matches = [...normalizedXml.matchAll(/<sheet\b[^>]*name="([^"]+)"[^>]*r:id="([^"]+)"/gi)]
  // Fallback se r:id vier antes de name
  if (matches.length === 0) {
    const reverseMatches = [
      ...normalizedXml.matchAll(/<sheet\b[^>]*r:id="([^"]+)"[^>]*name="([^"]+)"/gi)
    ]
    for (const m of reverseMatches) {
      relOrder.push(m[2])
    }
  } else {
    for (const match of matches) {
      relOrder.push(match[1])
    }
  }

  const codeNames = [...normalizedXml.matchAll(/<sheetPr\b[^>]*codeName="([^"]+)"/gi)].map(
    (match) => match[1]
  )
  for (let index = 0; index < Math.min(relOrder.length, codeNames.length); index += 1) {
    names.set(codeNames[index], relOrder[index])
  }

  if (names.size <= 1) {
    for (const match of normalizedXml.matchAll(sheetRegex)) {
      const sheetName = match[1]
      // Se não temos o codeName, usamos o nome de exibição como fallback.
      // O VBA muitas vezes usa o mesmo nome se não houver conflitos.
      if (![...names.values()].includes(sheetName)) {
        names.set(sheetName, sheetName)
      }
    }
  }

  return names
}

// Função adicional para agrupar os módulos por tipo
export function groupModulesByType(modules: VbaModule[]): {
  excelObjects: VbaModule[]
  classModules: VbaModule[]
  userForms: VbaModule[]
  standardModules: VbaModule[]
} {
  return {
    excelObjects: modules.filter((m) => m.type === 'excel'),
    classModules: modules.filter((m) => m.type === 'class'),
    userForms: modules.filter((m) => m.type === 'form'),
    standardModules: modules.filter((m) => m.type === 'module')
  }
}
