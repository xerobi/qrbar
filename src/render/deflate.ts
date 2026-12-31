// Copyright (c) 2026 Xerobi Labs (https://xerobi.com)
// SPDX-License-Identifier: MIT
// Author: Anis Afifi

/**
 * A small synchronous zlib compressor (RFC 1950/1951): one fixed-Huffman block, matching only
 * at the given distances. That is enough for flat images, where pixels repeat the one to the
 * left or the row above.
 */

//  -----------------------------------------------------------------------------------------------------

const LENGTH_BASE = [
  3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131,
  163, 195, 227, 258,
]
const LENGTH_EXTRA = [
  0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0,
]
const DISTANCE_BASE = [
  1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049,
  3073, 4097, 6145, 8193, 12289, 16385, 24577,
]

const lastAtMost = (table: number[], value: number) => {
  let i = table.length - 1
  while ((table[i] as number) > value) i--
  return i
}

/** Compresses data into a zlib stream. */
export function zlibCompress(data: Uint8Array, distances: number[], checksum: number): Uint8Array {
  const out: number[] = [0x78, 0x01]
  let buffer = 0
  let count = 0
  /** Writes `length` bits, least significant first. */
  const bits = (value: number, length: number) => {
    buffer |= value << count
    count += length
    while (count >= 8) {
      out.push(buffer & 255)
      buffer >>>= 8
      count -= 8
    }
  }
  /** Huffman codes are written most significant bit first. */
  const code = (value: number, length: number) => {
    let reversed = 0
    for (let i = 0; i < length; i++) reversed |= ((value >>> i) & 1) << (length - 1 - i)
    bits(reversed, length)
  }
  const symbol = (s: number) => {
    if (s < 144) code(0x30 + s, 8)
    else if (s < 256) code(0x190 + s - 144, 9)
    else if (s < 280) code(s - 256, 7)
    else code(0xc0 + s - 280, 8)
  }

  bits(1, 1) // final block
  bits(1, 2) // fixed Huffman codes
  const usable = distances.filter((d) => d <= 32768)
  for (let i = 0; i < data.length; ) {
    let length = 0
    let distance = 0
    for (const d of usable) {
      if (d > i) continue
      let n = 0
      while (n < 258 && i + n < data.length && data[i + n] === data[i + n - d]) n++
      if (n > length) {
        length = n
        distance = d
      }
    }
    if (length < 3) {
      symbol(data[i] as number)
      i++
      continue
    }
    const l = lastAtMost(LENGTH_BASE, length)
    symbol(257 + l)
    bits(length - (LENGTH_BASE[l] as number), LENGTH_EXTRA[l] as number)
    const d = lastAtMost(DISTANCE_BASE, distance)
    code(d, 5)
    bits(distance - (DISTANCE_BASE[d] as number), d < 4 ? 0 : (d >> 1) - 1)
    i += length
  }
  symbol(256) // end of block
  if (count > 0) out.push(buffer & 255)
  out.push(checksum >>> 24, (checksum >>> 16) & 255, (checksum >>> 8) & 255, checksum & 255)
  return Uint8Array.from(out)
}
