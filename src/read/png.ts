// Copyright (c) 2026 Xerobi Labs (https://xerobi.com)
// SPDX-License-Identifier: MIT
// Author: Anis Afifi

import type { ImageLike } from './image.ts'

//  -----------------------------------------------------------------------------------------------------

/** Decompresses a zlib stream with the platform's `DecompressionStream` (no library needed). */
async function inflate(data: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('This runtime has no DecompressionStream, which decodePNG needs')
  }
  const stream = new Blob([data as BlobPart])
    .stream()
    .pipeThrough(new DecompressionStream('deflate'))
  return new Uint8Array(await new Response(stream).arrayBuffer())
}

const CHANNELS: Record<number, number> = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }
const ADAM7 = [
  [0, 0, 8, 8],
  [4, 0, 8, 8],
  [0, 4, 4, 8],
  [2, 0, 4, 4],
  [0, 2, 2, 4],
  [1, 0, 2, 2],
  [0, 1, 1, 2],
] as const

function paeth(a: number, b: number, c: number): number {
  const p = a + b - c
  const pa = Math.abs(p - a)
  const pb = Math.abs(p - b)
  const pc = Math.abs(p - c)
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c
}

/**
 * Decodes a PNG into RGBA pixels. Supports every colour type and bit depth, palettes,
 * transparency and Adam7 interlacing. Transparent pixels are kept (alpha is preserved).
 *
 * @throws {Error} if the data is not a valid PNG.
 */
export async function decodePNG(
  bytes: Uint8Array,
): Promise<ImageLike & { data: Uint8ClampedArray }> {
  const signature = [137, 80, 78, 71, 13, 10, 26, 10]
  if (bytes.length < 8 || signature.some((b, i) => bytes[i] !== b))
    throw new Error('Not a PNG file')

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  let width = 0
  let height = 0
  let depth = 0
  let colorType = 0
  let interlace = 0
  let palette: Uint8Array | null = null
  let transparency: Uint8Array | null = null
  const idat: Uint8Array[] = []

  for (let o = 8; o + 8 <= bytes.length; ) {
    const length = view.getUint32(o)
    const type = String.fromCharCode(
      bytes[o + 4] as number,
      bytes[o + 5] as number,
      bytes[o + 6] as number,
      bytes[o + 7] as number,
    )
    const body = bytes.subarray(o + 8, o + 8 + length)
    if (body.length < length) throw new Error('Truncated PNG')
    if (type === 'IHDR') {
      width = view.getUint32(o + 8)
      height = view.getUint32(o + 12)
      depth = body[8] as number
      colorType = body[9] as number
      interlace = body[12] as number
    } else if (type === 'PLTE') palette = body
    else if (type === 'tRNS') transparency = body
    else if (type === 'IDAT') idat.push(body)
    else if (type === 'IEND') break
    o += 12 + length
  }
  if (!width || !height || !(colorType in CHANNELS) || ![1, 2, 4, 8, 16].includes(depth)) {
    throw new Error('Unsupported or corrupt PNG header')
  }
  if (colorType === 3 && !palette) throw new Error('PNG is missing its palette')

  const total = idat.reduce((n, c) => n + c.length, 0)
  const joined = new Uint8Array(total)
  let at = 0
  for (const c of idat) {
    joined.set(c, at)
    at += c.length
  }
  const raw = await inflate(joined)

  const channels = CHANNELS[colorType] as number
  const bitsPerPixel = channels * depth
  const bpp = Math.max(1, bitsPerPixel >> 3)
  const out = new Uint8ClampedArray(width * height * 4)
  const maxValue = (1 << Math.min(depth, 8)) - 1

  const sampleAt = (line: Uint8Array, index: number): number => {
    if (depth === 8) return line[index] as number
    if (depth === 16) return line[index * 2] as number // keep the high byte
    const perByte = 8 / depth
    const byte = line[Math.floor(index / perByte)] as number
    return (byte >> (8 - depth * ((index % perByte) + 1))) & maxValue
  }

  let offset = 0
  const passes = interlace ? ADAM7 : ([[0, 0, 1, 1]] as const)
  for (const [x0, y0, dx, dy] of passes) {
    const pw = Math.ceil((width - x0) / dx)
    const ph = Math.ceil((height - y0) / dy)
    if (pw <= 0 || ph <= 0) continue
    const stride = Math.ceil((pw * bitsPerPixel) / 8)
    let prev = new Uint8Array(stride)
    for (let row = 0; row < ph; row++) {
      const filter = raw[offset++] as number
      const line = raw.slice(offset, offset + stride)
      if (line.length < stride) throw new Error('PNG image data is truncated')
      offset += stride
      for (let i = 0; i < stride; i++) {
        const a = i >= bpp ? (line[i - bpp] as number) : 0
        const b = prev[i] as number
        const c = i >= bpp ? (prev[i - bpp] as number) : 0
        let add = 0
        if (filter === 1) add = a
        else if (filter === 2) add = b
        else if (filter === 3) add = (a + b) >> 1
        else if (filter === 4) add = paeth(a, b, c)
        else if (filter !== 0) throw new Error(`Bad PNG filter type ${filter}`)
        line[i] = ((line[i] as number) + add) & 255
      }
      for (let px = 0; px < pw; px++) {
        const x = x0 + px * dx
        const y = y0 + row * dy
        const o = (y * width + x) * 4
        let r: number
        let g: number
        let b: number
        let alpha = 255
        if (colorType === 3) {
          const idx = sampleAt(line, px)
          const pal = palette as Uint8Array
          r = pal[idx * 3] as number
          g = pal[idx * 3 + 1] as number
          b = pal[idx * 3 + 2] as number
          if (transparency && idx < transparency.length) alpha = transparency[idx] as number
        } else if (colorType === 0 || colorType === 4) {
          const v = (sampleAt(line, px * channels) * 255) / maxValue
          r = g = b = v
          if (colorType === 4) alpha = (sampleAt(line, px * 2 + 1) * 255) / maxValue
        } else {
          r = (sampleAt(line, px * channels) * 255) / maxValue
          g = (sampleAt(line, px * channels + 1) * 255) / maxValue
          b = (sampleAt(line, px * channels + 2) * 255) / maxValue
          if (colorType === 6) alpha = (sampleAt(line, px * 4 + 3) * 255) / maxValue
        }
        out[o] = r
        out[o + 1] = g
        out[o + 2] = b
        out[o + 3] = alpha
      }
      prev = line
    }
  }
  return { data: out, width, height }
}
