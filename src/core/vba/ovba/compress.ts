/**
 * MS-OVBA [MS-OVBA] 2.4.1 compression.
 *
 * Greedy LZ77 over 4096-byte chunks with the CopyToken layout mandated by the
 * specification. Verified by round-trip tests against `decompressContainer`
 * and against real VBE-produced projects.
 */

const CHUNK_MAX_DATA = 4096
const MAX_CHAIN = 64

function chunkHeader(size: number, compressed: boolean): [number, number] {
  const value = (compressed ? 0x8000 : 0) | 0x3000 | (size - 3)
  return [value & 0xff, (value >> 8) & 0xff]
}

function hashKey(data: Uint8Array, index: number): number {
  return data[index] | (data[index + 1] << 8) | (data[index + 2] << 16)
}

function matchLength(data: Uint8Array, from: number, to: number, limit: number): number {
  let length = 0
  while (length < limit && data[from + length] === data[to + length]) length++
  return length
}

/** Encodes the chunk body (flag bytes + token bytes). */
function compressChunkBody(data: Uint8Array): Uint8Array {
  const out: number[] = []
  let flagByte = 0
  let bitIndex = 0
  let pending: number[] = []
  const chains = new Map<number, number[]>()

  const flushGroup = (): void => {
    out.push(flagByte, ...pending)
    pending = []
    flagByte = 0
    bitIndex = 0
  }

  const emitLiteral = (byte: number): void => {
    pending.push(byte)
    bitIndex++
    if (bitIndex === 8) flushGroup()
  }

  const emitCopy = (token: number): void => {
    flagByte |= 1 << bitIndex
    pending.push(token & 0xff, (token >> 8) & 0xff)
    bitIndex++
    if (bitIndex === 8) flushGroup()
  }

  const remember = (index: number): void => {
    if (index + 2 >= data.length) return
    const key = hashKey(data, index)
    const bucket = chains.get(key)
    if (!bucket) {
      chains.set(key, [index])
      return
    }
    bucket.push(index)
    if (bucket.length > MAX_CHAIN * 2) bucket.splice(0, bucket.length - MAX_CHAIN)
  }

  let index = 0
  while (index < data.length) {
    let bitCount = 4
    while (1 << bitCount < index) bitCount++
    if (bitCount > 12) bitCount = 12
    const maxDistance = 1 << bitCount
    const lengthMask = 0xffff >> bitCount
    const maxLength = Math.min(data.length - index, lengthMask + 3, CHUNK_MAX_DATA)

    let bestLength = 0
    let bestPosition = 0

    if (index + 2 < data.length && maxLength >= 3) {
      const bucket = chains.get(hashKey(data, index))
      if (bucket) {
        const limit = Math.min(bucket.length, MAX_CHAIN)
        for (let c = bucket.length - 1, seen = 0; c >= 0 && seen < limit; c--, seen++) {
          const candidate = bucket[c]
          const distance = index - candidate
          if (distance <= 0 || distance > maxDistance) continue
          const length = matchLength(data, candidate, index, maxLength)
          if (length > bestLength) {
            bestLength = length
            bestPosition = candidate
            if (length === maxLength) break
          }
        }
      }
    }

    if (bestLength >= 3) {
      const distance = index - bestPosition
      const token = ((distance - 1) << (16 - bitCount)) | (bestLength - 3)
      emitCopy(token)
      for (let k = 0; k < bestLength; k++) remember(index + k)
      index += bestLength
    } else {
      emitLiteral(data[index])
      remember(index)
      index++
    }
  }

  if (bitIndex !== 0) flushGroup()
  return new Uint8Array(out)
}

/**
 * Compresses a module source into a `CompressedContainer` (leading 0x01 byte).
 * The caller is responsible for appending the 4-byte uncompressed size.
 */
export function compressContainer(source: Uint8Array): Uint8Array {
  const out: number[] = [0x01]
  let offset = 0

  while (offset < source.length) {
    const chunk = source.subarray(offset, Math.min(offset + CHUNK_MAX_DATA, source.length))
    offset += chunk.length

    // Raw chunks are only legal for exactly 4096 bytes.
    const body = compressChunkBody(chunk)
    const useRaw = chunk.length === CHUNK_MAX_DATA && body.length > CHUNK_MAX_DATA

    if (useRaw) {
      const size = CHUNK_MAX_DATA + 2
      const [lo, hi] = chunkHeader(size, false)
      out.push(lo, hi)
      for (let i = 0; i < chunk.length; i++) out.push(chunk[i])
      continue
    }

    const size = 2 + body.length
    const [lo, hi] = chunkHeader(size, true)
    out.push(lo, hi)
    for (let i = 0; i < body.length; i++) out.push(body[i])
  }

  return new Uint8Array(out)
}

export interface CompressedModule {
  container: Uint8Array
  uncompressedSize: number
}

export function compressModuleText(source: Uint8Array): CompressedModule {
  return { container: compressContainer(source), uncompressedSize: source.length }
}
