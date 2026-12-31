// Copyright (c) 2026 Xerobi Labs (https://xerobi.com)
// SPDX-License-Identifier: MIT
// Author: Anis Afifi

import type { QrResult } from '../qr/encode.ts'
import type { ImageLike } from '../read/image.ts'
import { zlibCompress } from './deflate.ts'
import { type RenderInput, type RenderOptions, resolveBorder, symbolGrid } from './input.ts'
import {
  hasStyle,
  type LogoPlacement,
  layout,
  resolveStyled,
  type Shape,
  type StyleOptions,
} from './style.ts'

//  -----------------------------------------------------------------------------------------------------

/** Logo placed on a PNG QR code. */
export interface PngLogo extends LogoPlacement {
  /** Logo pixels (RGBA, RGB or gray), for example from `decodePNG` or a canvas `ImageData`. */
  image: ImageLike
}

/** Options for `renderPNG`. */
export interface PngOptions extends RenderOptions, StyleOptions {
  /** Logo in the middle of a QR code. Text input then defaults to ECC `H`. */
  logo?: PngLogo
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

  return assemble(parts)
}

function assemble(parts: Uint8Array[]): Uint8Array {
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

/** Whether a point is inside a box with individual corner radii, as a signed distance. */
function distance(
  px: number,
  py: number,
  x: number,
  y: number,
  width: number,
  radii: number[],
  height = width,
) {
  const [tl, tr, br, bl] = radii as [number, number, number, number]
  const right = x + width
  const bottom = y + height
  if (px < x + tl && py < y + tl) return Math.hypot(px - x - tl, py - y - tl) - tl
  if (px > right - tr && py < y + tr) return Math.hypot(px - right + tr, py - y - tr) - tr
  if (px > right - br && py > bottom - br) {
    return Math.hypot(px - right + br, py - bottom + br) - br
  }
  if (px < x + bl && py > bottom - bl) return Math.hypot(px - x - bl, py - bottom + bl) - bl
  return Math.max(x - px, px - right, y - py, py - bottom)
}

/** Draws `color` over one pixel with the given coverage (0-1). */
function blend(out: Uint8Array, at: number, color: ArrayLike<number>, coverage: number): void {
  const a = ((color[3] as number) / 255) * coverage
  if (a <= 0) return
  const under = (out[at + 3] as number) / 255
  const alpha = a + under * (1 - a)
  for (let i = 0; i < 3; i++) {
    out[at + i] = Math.round(
      ((color[i] as number) * a + (out[at + i] as number) * under * (1 - a)) / alpha,
    )
  }
  out[at + 3] = Math.round(alpha * 255)
}

/** Draws the logo fitted into a square, keeping its aspect ratio, with area sampling. */
function drawLogo(
  out: Uint8Array,
  stride: number,
  image: ImageLike,
  x: number,
  y: number,
  size: number,
  radius: number,
): void {
  const { data, width, height } = image
  const channels = data.length / (width * height)
  if (![1, 3, 4].includes(channels)) {
    throw new RangeError('logo.image data does not match its width and height')
  }
  const scale = size / Math.max(width, height)
  const left = x + (size - width * scale) / 2
  const top = y + (size - height * scale) / 2
  const samples = Math.min(8, Math.max(2, Math.ceil(1 / scale)))
  const source = [0, 0, 0, 255]
  // Rounded against the fitted picture, so logos that are not square get round corners too.
  const w = width * scale
  const h = height * scale
  const r = radius * Math.min(w, h)
  const corners = [r, r, r, r]
  const mask = (px: number, py: number) => {
    // Only corner pixels are masked: straight edges are already smoothed by the sampling.
    const inCorner = (px < left + r || px > left + w - r) && (py < top + r || py > top + h - r)
    if (!inCorner) return 1
    return Math.min(1, Math.max(0, 0.5 - distance(px, py, left, top, w, corners, h)))
  }

  for (let py = Math.floor(top); py < Math.ceil(top + height * scale); py++) {
    for (let px = Math.floor(left); px < Math.ceil(left + width * scale); px++) {
      const sum = [0, 0, 0, 0]
      for (let j = 0; j < samples; j++) {
        for (let i = 0; i < samples; i++) {
          const sx = Math.floor((px + (i + 0.5) / samples - left) / scale)
          const sy = Math.floor((py + (j + 0.5) / samples - top) / scale)
          if (sx < 0 || sy < 0 || sx >= width || sy >= height) continue
          const p = (sy * width + sx) * channels
          const a = channels === 4 ? (data[p + 3] as number) : 255
          for (let c = 0; c < 3; c++) {
            sum[c] = (sum[c] as number) + (data[p + (channels === 1 ? 0 : c)] as number) * a
          }
          sum[3] = (sum[3] as number) + a
        }
      }
      const alpha = sum[3] as number
      if (alpha === 0) continue
      for (let c = 0; c < 3; c++) source[c] = (sum[c] as number) / alpha
      const coverage = (alpha / (255 * samples * samples)) * mask(px + 0.5, py + 0.5)
      blend(out, py * stride + 1 + px * 4, source, coverage)
    }
  }
}

/** Renders a styled QR code as an anti-aliased 8-bit RGBA PNG. */
function styledPng(
  qr: QrResult,
  options: PngOptions,
  border: number,
  scale: number,
  fg: Rgba,
  bg: Rgba,
): Uint8Array {
  const { modules, finders, logo } = layout(qr, options)
  const ring = options.cornerColor ? parseColor(options.cornerColor, 'cornerColor') : fg
  const centre = options.cornerDotColor
    ? parseColor(options.cornerDotColor, 'cornerDotColor')
    : ring
  const width = (qr.size + border * 2) * scale
  const stride = width * 4 + 1 // each row starts with filter byte 0
  const raw = new Uint8Array(stride * width)
  for (let y = 0; y < width; y++) {
    for (let x = 0; x < width; x++) raw.set(bg, y * stride + 1 + x * 4)
  }

  const fill = (shape: Shape, color: Rgba, hole?: Shape) => {
    const toPixels = (s: Shape) => ({
      x: (s.x + border) * scale,
      y: (s.y + border) * scale,
      size: s.size * scale,
      radii: s.radii.map((r) => r * scale),
    })
    const outer = toPixels(shape)
    const inner = hole && toPixels(hole)
    const cover = (px: number, py: number, s: typeof outer) =>
      Math.min(1, Math.max(0, 0.5 - distance(px, py, s.x, s.y, s.size, s.radii)))
    for (let y = outer.y; y < outer.y + outer.size; y++) {
      for (let x = outer.x; x < outer.x + outer.size; x++) {
        let coverage = cover(x + 0.5, y + 0.5, outer)
        if (inner) coverage -= cover(x + 0.5, y + 0.5, inner)
        blend(raw, y * stride + 1 + x * 4, color, coverage)
      }
    }
  }

  for (const shape of modules) fill(shape, fg)
  for (const finder of finders) {
    fill(finder.outer, ring, finder.hole)
    fill(finder.centre, centre)
  }
  if (logo && options.logo) {
    if (options.logo.background) {
      const { x, y, size } = logo.clear
      const r = logo.radius * size
      const color = parseColor(options.logo.background, 'logo.background')
      fill({ x, y, size, radii: [r, r, r, r] }, color)
    }
    drawLogo(
      raw,
      stride,
      options.logo.image,
      (logo.x + border) * scale,
      (logo.y + border) * scale,
      logo.size * scale,
      logo.radius,
    )
  }

  const ihdr = new Uint8Array([...u32(width), ...u32(width), 8, 6, 0, 0, 0])
  return assemble([
    chunk('IHDR', ihdr),
    chunk('IDAT', zlibCompress(raw, [4, stride], adler32(raw))),
    chunk('IEND', new Uint8Array(0)),
  ])
}

/**
 * Renders a QR code or barcode as PNG bytes. Needs no canvas or native code.
 * Barcode PNGs contain the bars only; use {@link renderSVG} for human-readable text.
 */
export function renderPNG(input: RenderInput, options: PngOptions = {}): Uint8Array {
  const code = resolveStyled(input, options)
  const border = resolveBorder(code, options.border)
  const moduleSize = Math.floor(options.moduleSize ?? (code.kind === 'qr' ? 8 : 2))
  if (!(moduleSize >= 1)) throw new RangeError('moduleSize must be at least 1')
  const fg = parseColor(options.foreground ?? '#000000', 'foreground')
  const bg = parseColor(options.background ?? '#ffffff', 'background')
  const invert = options.invert ?? false
  if (code.kind === 'qr' && hasStyle(options)) {
    // `invert` swaps foreground and background; a transparent side becomes white, as in SVG.
    const light: Rgba = bg[3] === 0 ? [255, 255, 255, 255] : bg
    return styledPng(code, options, border, moduleSize, invert ? light : fg, invert ? fg : bg)
  }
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
