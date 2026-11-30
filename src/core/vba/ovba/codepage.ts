import iconv from 'iconv-lite'

/**
 * VBA stores module text in the code page declared by the PROJECT stream
 * (`CodePage=1252`). Decoding with the wrong table silently mangles accented
 * characters, so every read/write goes through this module.
 */

const SUPPORTED = new Set([
  'cp437',
  'cp850',
  'cp852',
  'cp866',
  'cp874',
  'cp932',
  'cp936',
  'cp949',
  'cp950',
  'cp1250',
  'cp1251',
  'cp1252',
  'cp1253',
  'cp1254',
  'cp1255',
  'cp1256',
  'cp1257',
  'cp1258',
  'utf8',
  'utf16le'
])

export const DEFAULT_CODE_PAGE = 1252

export function iconvEncoding(codePage: number): string {
  const cp = Number.isFinite(codePage) && codePage > 0 ? codePage : DEFAULT_CODE_PAGE
  if (cp === 65001) return 'utf8'
  const label = `cp${cp}`
  return SUPPORTED.has(label) ? label : 'cp1252'
}

export function isCodePageSupported(codePage: number): boolean {
  return iconvEncoding(codePage) === (codePage === 65001 ? 'utf8' : `cp${codePage}`)
}

export function decodeText(bytes: Uint8Array, codePage = DEFAULT_CODE_PAGE): string {
  return iconv.decode(Buffer.from(bytes), iconvEncoding(codePage))
}

export function encodeText(text: string, codePage = DEFAULT_CODE_PAGE): Uint8Array {
  const encoded = iconv.encode(text, iconvEncoding(codePage))
  return new Uint8Array(encoded.buffer, encoded.byteOffset, encoded.byteLength)
}

/** Windows-1252 reverse table used for the exact round-trip of 0x80-0x9F. */
const CP1252_REVERSE = new Map<number, number>([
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

/** Decodes a byte that iconv would not map, using the CP1252 0x80-0x9F table. */
export function cp1252Char(byte: number): string {
  if (byte < 0x80 || byte >= 0xa0) return String.fromCharCode(byte)
  for (const [unicode, code] of CP1252_REVERSE) {
    if (code === byte) return String.fromCharCode(unicode)
  }
  return '\uFFFD'
}
