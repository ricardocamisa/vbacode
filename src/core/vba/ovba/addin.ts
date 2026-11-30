/**
 * Conversão de um livro OOXML macro-enabled (`.xlsm`) num suplemento
 * `.xlam` sem passar pelo Excel.
 *
 * Um `.xlam` OOXML é o mesmo pacote de um `.xlsm`, com o tipo de conteúdo do
 * workbook alterado para `addin.macroEnabled.main+xml` e a janela do livro
 * escondida pelo Excel ao abrir. RibbonX, módulos VBA e restantes partes são
 * preservados.
 *
 * Só são aceites pacotes com o tipo de conteúdo de folha macro-enabled. Um
 * `.xlsb`, `.xls` ou `.xlsm` sem essa declaração é recusado em vez de gerar
 * um ficheiro que o Excel não abre.
 */
import JSZip from 'jszip'

const SHEET_CONTENT_TYPE = 'application/vnd.ms-excel.sheet.macroEnabled.main+xml'
const ADDIN_CONTENT_TYPE = 'application/vnd.ms-excel.addin.macroEnabled.main+xml'

export class AddinConversionError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'AddinConversionError'
  }
}

export async function convertPackageToAddin(packageBytes: Uint8Array): Promise<Uint8Array> {
  let zip: JSZip
  try {
    zip = await JSZip.loadAsync(packageBytes)
  } catch {
    throw new AddinConversionError('O ficheiro não é um pacote OOXML válido.')
  }

  const contentTypes = zip.file('[Content_Types].xml')
  if (!contentTypes) {
    throw new AddinConversionError('O pacote não contém [Content_Types].xml.')
  }
  const xml = await contentTypes.async('text')
  if (xml.includes(ADDIN_CONTENT_TYPE)) {
    throw new AddinConversionError('O pacote já é um suplemento .xlam.')
  }
  if (!xml.includes(SHEET_CONTENT_TYPE)) {
    throw new AddinConversionError(
      'Só livros .xlsm com macros podem ser convertidos em .xlam; este pacote não declara folha macro-enabled.'
    )
  }
  if (!zip.file('xl/workbook.xml') || !zip.file('xl/vbaProject.bin')) {
    throw new AddinConversionError('O pacote não contém workbook.xml ou vbaProject.bin.')
  }

  zip.file('[Content_Types].xml', xml.replace(SHEET_CONTENT_TYPE, ADDIN_CONTENT_TYPE))
  const converted = await zip.generateAsync({
    type: 'uint8array',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 }
  })
  const verified = await JSZip.loadAsync(converted)
  const verifiedTypes = await verified.file('[Content_Types].xml')?.async('text')
  if (!verifiedTypes?.includes(ADDIN_CONTENT_TYPE)) {
    throw new AddinConversionError('A conversão não produziu um suplemento válido.')
  }
  return converted
}

export async function isAddinPackage(packageBytes: Uint8Array): Promise<boolean> {
  try {
    const zip = await JSZip.loadAsync(packageBytes)
    const xml = await zip.file('[Content_Types].xml')?.async('text')
    return Boolean(xml?.includes(ADDIN_CONTENT_TYPE))
  } catch {
    return false
  }
}
