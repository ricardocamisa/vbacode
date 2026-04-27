/**
 * MS-OVBA Decompression algorithm implementation.
 * Based on [MS-OVBA]: Office VBA File Format Structure, section 2.4.1
 */

export function decompressVba(compressed: Uint8Array): Uint8Array {
  let offset = 0

  // The first byte must be 0x01
  if (compressed[offset++] !== 0x01) {
    throw new Error('Invalid VBA compression header (expected 0x01)')
  }

  const out: number[] = []

  while (offset < compressed.length) {
    // Each chunk has a 2-byte header
    if (offset + 1 >= compressed.length) break
    const view = new DataView(compressed.buffer, compressed.byteOffset, compressed.byteLength)
    const header = view.getUint16(offset, true)
    offset += 2

    // Bits 12-14: Reserved (must be 0b011 = 3)
    const reserved = (header >> 12) & 0x7
    if (reserved !== 3) {
      throw new Error(
        `Invalid VBA compression header: reserved bits are not 0b011 (got ${reserved})`
      )
    }

    // Bits 0-11: Size of the chunk minus 3
    // Bit 15: Compression flag (1 = compressed, 0 = uncompressed)
    const chunkSize = (header & 0x0fff) + 3
    const isCompressed = (header & 0x8000) !== 0
    // De acordo com [MS-OVBA] 2.4.1.3.12, ChunkSize inclui os 2 bytes do ChunkHeader.
    // Como o offset já avançou 2 bytes para ler o header, o tamanho dos dados é chunkSize - 2.
    const chunkDataLength = chunkSize - 2
    const chunkEnd = offset + chunkDataLength

    if (!isCompressed) {
      // Raw copy
      for (let i = 0; i < chunkDataLength && offset < compressed.length; i++) {
        out.push(compressed[offset++])
      }
    } else {
      // Decompress chunk
      const chunkStartOffset = out.length
      while (offset < chunkEnd && offset < compressed.length) {
        const flags = compressed[offset++]
        for (let i = 0; i < 8 && offset < chunkEnd && offset < compressed.length; i++) {
          if ((flags & (1 << i)) === 0) {
            // Literal Token: just one byte
            out.push(compressed[offset++])
          } else {
            // Copy Token: 2 bytes encoding distance and length
            if (offset + 1 >= compressed.length) break
            const view = new DataView(
              compressed.buffer,
              compressed.byteOffset,
              compressed.byteLength
            )
            const copyToken = view.getUint16(offset, true)
            offset += 2

            // Calculate bitCount (n) based on current position in the chunk
            const currentChunkPos = out.length - chunkStartOffset

            // bitCount is the smallest integer n such that 2^n >= currentChunkPos,
            // with a minimum of 4 and a maximum of 12.
            let bitCount = 4
            while (1 << bitCount < currentChunkPos) {
              bitCount++
            }
            if (bitCount > 12) bitCount = 12

            const lengthMask = 0xffff >> bitCount
            const offsetMask = ~lengthMask & 0xffff

            const length = (copyToken & lengthMask) + 3
            const dist = ((copyToken & offsetMask) >> (16 - bitCount)) + 1

            const sourceIdx = out.length - dist
            for (let k = 0; k < length; k++) {
              out.push(out[sourceIdx + k])
            }
          }
        }
      }
    }
  }

  return new Uint8Array(out)
}
