/**
 * MS-OVBA [MS-OVBA] 2.4.1 decompression.
 *
 * Implemented from the specification rather than heuristics: every chunk
 * header is validated, every copy token is bounds-checked and malformed input
 * raises `OvbaError` instead of silently producing garbage.
 */

export class OvbaError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'OvbaError'
  }
}

const CHUNK_MAX_DATA = 4096
const DEFAULT_MAX_OUTPUT = 64 * 1024 * 1024

class ByteSink {
  private buffer = new Uint8Array(1024)
  private length = 0

  constructor(private readonly maxLength: number) {}

  get size(): number {
    return this.length
  }

  private ensure(extra: number): void {
    if (this.length + extra > this.maxLength) {
      throw new OvbaError(`Decompressed stream exceeds the ${this.maxLength} byte safety limit`)
    }
    if (this.length + extra <= this.buffer.length) return
    let capacity = this.buffer.length * 2
    while (capacity < this.length + extra) capacity *= 2
    const next = new Uint8Array(capacity)
    next.set(this.buffer.subarray(0, this.length))
    this.buffer = next
  }

  push(byte: number): void {
    this.ensure(1)
    this.buffer[this.length++] = byte
  }

  pushSlice(bytes: Uint8Array, start: number, end: number): void {
    const count = end - start
    this.ensure(count)
    this.buffer.set(bytes.subarray(start, end), this.length)
    this.length += count
  }

  /** Byte already written, relative to the sink start. */
  at(index: number): number {
    return this.buffer[index]
  }

  toUint8Array(): Uint8Array {
    return this.buffer.slice(0, this.length)
  }
}

export interface DecompressResult {
  data: Uint8Array
  /** Number of input bytes consumed (container start -> end). */
  byteLength: number
  chunks: number
}

/**
 * Decompresses a `CompressedContainer` starting at `offset`.
 * The container must begin with the 0x01 signature byte.
 */
export function decompressContainer(
  input: Uint8Array,
  offset = 0,
  maxOutput = DEFAULT_MAX_OUTPUT
): DecompressResult {
  if (offset >= input.length || input[offset] !== 0x01) {
    throw new OvbaError('Invalid VBA compression signature (expected 0x01)')
  }

  let pos = offset + 1
  const out = new ByteSink(maxOutput)
  let chunks = 0

  while (pos + 2 <= input.length) {
    const header = input[pos] | (input[pos + 1] << 8)
    const chunkStart = pos
    pos += 2

    const reserved = (header >> 12) & 0x7
    if (reserved !== 0x3) {
      throw new OvbaError(`Invalid chunk header: reserved bits are ${reserved}, expected 3`)
    }

    const chunkSize = (header & 0x0fff) + 3
    const isCompressed = (header & 0x8000) !== 0
    const uncompressedStart = out.size

    let chunkEnd = chunkStart + chunkSize
    if (chunkEnd > input.length) {
      // Tolerate a truncated final chunk, but never read past the buffer.
      chunkEnd = input.length
    }

    if (!isCompressed) {
      const dataLength = chunkSize - 2
      const available = Math.min(dataLength, input.length - pos)
      out.pushSlice(input, pos, pos + available)
      if (available !== CHUNK_MAX_DATA) {
        throw new OvbaError('Invalid uncompressed chunk length (expected 4096 bytes)')
      }
      pos = chunkStart + chunkSize
    } else {
      while (pos < chunkEnd) {
        const flags = input[pos++]
        for (let bit = 0; bit < 8; bit++) {
          if (pos >= chunkEnd) break
          if ((flags & (1 << bit)) === 0) {
            out.push(input[pos++])
            continue
          }
          if (pos + 1 >= chunkEnd) {
            throw new OvbaError('Truncated copy token')
          }
          const token = input[pos] | (input[pos + 1] << 8)
          pos += 2

          const chunkPosition = out.size - uncompressedStart
          let bitCount = 4
          while (1 << bitCount < chunkPosition) bitCount++
          if (bitCount > 12) bitCount = 12

          const lengthMask = 0xffff >> bitCount
          const length = (token & lengthMask) + 3
          const distance = (token >> (16 - bitCount)) + 1

          if (distance > chunkPosition) {
            throw new OvbaError(
              `Invalid copy token: distance ${distance} exceeds chunk position ${chunkPosition}`
            )
          }
          if (chunkPosition + length > CHUNK_MAX_DATA) {
            throw new OvbaError('Invalid copy token: chunk decompressed beyond 4096 bytes')
          }

          const sourceIndex = out.size - distance
          for (let k = 0; k < length; k++) {
            out.push(out.at(sourceIndex + k))
          }
        }
      }
      pos = chunkStart + chunkSize
    }

    chunks++
    if (chunks > 0xffff) {
      throw new OvbaError('Too many chunks')
    }
  }

  return { data: out.toUint8Array(), byteLength: pos - offset, chunks }
}
