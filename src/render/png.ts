// Copyright (c) 2026 Xerobi Labs (https://xerobi.com)
// SPDX-License-Identifier: MIT
// Author: Anis Afifi

import {
  type RenderInput,
  type RenderOptions,
  resolveBorder,
  resolveSymbol,
  symbolGrid,
} from './input.ts'

//  -----------------------------------------------------------------------------------------------------

export interface PngOptions extends RenderOptions {
  /** Pixels per module (QR) or per narrow bar (barcode). @default 8 for QR, 2 for barcodes */
  moduleSize?: number
  /** Colour of dark modules as `#rgb`, `#rrggbb` or with alpha. @default '#000000' */
  foreground?: string
  /** Colour of light modules as hex, or `'transparent'`. @default '#ffffff' */
  background?: string
  /** Barcode bar height in pixels. Barcode PNGs contain bars only, no text. @default 80 */
  height?: number
}

type Rgba = [number, number, number, number]

function parseColor(value: string, name: string): Rgba {
  if (value === 'transparent') return [255, 255, 255, 0]
  const m = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(value.trim())
  if (!m) throw new RangeError(`${name} must be a hex colour like #1a2b3c (got "${value}")`)
  let hex = m[1] as string
  if (hex.length <= 4) hex = [...hex].map((c) => c + c).join('')
  const byte = (i: number) => Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16)
  return [byte(0), byte(1), byte(2), hex.length === 8 ? byte(3) : 255]
}

const CRC_TABLE = new Uint32Array(256)
for (let n = 0; n < 256; n++) {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  CRC_TABLE[n] = c >>> 0
}

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff
  for (let i = 0; i < bytes.length; i++)
    c = (CRC_TABLE[(c ^ (bytes[i] as number)) & 0xff] as number) ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

function adler32(bytes: Uint8Array): number {
  let a = 1
  let b = 0
  for (let i = 0; i < bytes.length; i++) {
    a = (a + (bytes[i] as number)) % 65521
    b = (b + a) % 65521
  }
  return ((b << 16) | a) >>> 0
}

function u32(n: number): number[] {
  return [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]
}

function chunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length)
  out.set(u32(data.length), 0)
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i)
  out.set(data, 8)
  out.set(u32(crc32(out.subarray(4, 8 + data.length))), 8 + data.length)
  return out
}

/** zlib stream made of stored (uncompressed) deflate blocks. 1-bit images stay small. */
function zlibStore(data: Uint8Array): Uint8Array {
  const blocks = Math.max(1, Math.ceil(data.length / 65535))
  const out = new Uint8Array(2 + data.length + blocks * 5 + 4)
  out[0] = 0x78
  out[1] = 0x01
  let o = 2
  for (let i = 0; i < blocks; i++) {
    const part = data.subarray(i * 65535, (i + 1) * 65535)
    out[o++] = i === blocks - 1 ? 1 : 0
    out[o++] = part.length & 255
    out[o++] = part.length >>> 8
    out[o++] = ~part.length & 255
    out[o++] = (~part.length >>> 8) & 255
    out.set(part, o)
    o += part.length
  }
  out.set(u32(adler32(data)), o)
  return out
}

/** Encodes a 1-bit indexed PNG. `rows[y][x]` is true for the foreground colour. */
function encodePng(
  rows: boolean[][],
  xScale: number,
  yScale: number,
  fg: Rgba,
  bg: Rgba,
): Uint8Array {
  const gridWidth = rows[0]?.length ?? 0
  const width = gridWidth * xScale
  const height = rows.length * yScale
  const stride = 1 + Math.ceil(width / 8)
  const raw = new Uint8Array(stride * height)
  let offset = 0
  for (const row of rows) {
    const line = new Uint8Array(stride) // filter byte 0 + packed pixels
    for (let x = 0; x < gridWidth; x++) {
      if (!row[x]) continue
      for (let k = 0; k < xScale; k++) {
        const px = x * xScale + k
        line[1 + (px >> 3)] = (line[1 + (px >> 3)] as number) | (0x80 >> (px & 7))
      }
    }
    for (let k = 0; k < yScale; k++) {
      raw.set(line, offset)
      offset += stride
    }
  }

  const ihdr = new Uint8Array([...u32(width), ...u32(height), 1, 3, 0, 0, 0])
  const plte = new Uint8Array([bg[0], bg[1], bg[2], fg[0], fg[1], fg[2]])
  const parts = [chunk('IHDR', ihdr), chunk('PLTE', plte)]
  if (bg[3] !== 255 || fg[3] !== 255) parts.push(chunk('tRNS', new Uint8Array([bg[3], fg[3]])))
  parts.push(chunk('IDAT', zlibStore(raw)), chunk('IEND', new Uint8Array(0)))

  const signature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
  const out = new Uint8Array(signature.length + parts.reduce((n, p) => n + p.length, 0))
  out.set(signature, 0)
  let at = signature.length
  for (const p of parts) {
    out.set(p, at)
    at += p.length
  }
  return out
}

/**
 * Renders a QR code or barcode as PNG bytes. Needs no canvas or native code.
 * Barcode PNGs contain the bars only; use {@link renderSVG} for human-readable text.
 */
export function renderPNG(input: RenderInput, options: PngOptions = {}): Uint8Array {
  const code = resolveSymbol(input, options)
  const border = resolveBorder(code, options.border)
  const moduleSize = Math.floor(options.moduleSize ?? (code.kind === 'qr' ? 8 : 2))
  if (!(moduleSize >= 1)) throw new RangeError('moduleSize must be at least 1')
  const fg = parseColor(options.foreground ?? '#000000', 'foreground')
  const bg = parseColor(options.background ?? '#ffffff', 'background')
  const invert = options.invert ?? false
  if (code.kind === 'qr') {
    return encodePng(symbolGrid(code, border, invert, 0), moduleSize, moduleSize, fg, bg)
  }
  const barHeight = Math.max(1, Math.floor(options.height ?? 80))
  return encodePng(symbolGrid(code, border, invert, 1), moduleSize, barHeight, fg, bg)
}

const BASE64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'

function toBase64(bytes: Uint8Array): string {
  let out = ''
  for (let i = 0; i < bytes.length; i += 3) {
    const n = ((bytes[i] as number) << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0)
    out += BASE64[(n >> 18) & 63] + BASE64[(n >> 12) & 63]
    out += i + 1 < bytes.length ? BASE64[(n >> 6) & 63] : '='
    out += i + 2 < bytes.length ? BASE64[n & 63] : '='
  }
  return out
}

/** Renders a PNG and returns it as a `data:image/png;base64,…` URL for `<img src>`. */
export function renderPNGDataURL(input: RenderInput, options: PngOptions = {}): string {
  return `data:image/png;base64,${toBase64(renderPNG(input, options))}`
}

/** Returns an SVG string as a `data:image/svg+xml` URL for `<img src>`. */
export function svgToDataURL(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
}
