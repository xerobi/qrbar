// Copyright (c) 2026 Xerobi Labs (https://xerobi.com)
// SPDX-License-Identifier: MIT
// Author: Anis Afifi

import { describe, expect, test } from 'bun:test'
import { inflateSync } from 'node:zlib'

import {
  encodeBarcode,
  encodeQR,
  renderANSI,
  renderPNG,
  renderPNGDataURL,
  renderSVG,
  renderUnicode,
  renderUnicodeCompact,
  svgToDataURL,
} from '../src/index.ts'

//  -----------------------------------------------------------------------------------------------------

describe('input handling', () => {
  test('renderers accept text, bytes, or an encoded symbol', () => {
    expect(renderSVG('hello')).toBe(renderSVG(encodeQR('hello')))
    expect(renderSVG(new TextEncoder().encode('hello'))).toBe(
      renderSVG(encodeQR(new TextEncoder().encode('hello'))),
    )
  })
  test('QR options pass through when given raw text', () => {
    expect(renderSVG('hello', { ecc: 'H' })).toBe(renderSVG(encodeQR('hello', { ecc: 'H' })))
  })
  test('rejects a negative border', () => {
    expect(() => renderSVG('x', { border: -1 })).toThrow(RangeError)
  })
})

describe('SVG', () => {
  test('QR geometry: viewBox includes the default 4-module quiet zone', () => {
    const qr = encodeQR('hello')
    const svg = renderSVG(qr)
    const total = qr.size + 8
    expect(svg).toContain(`viewBox="0 0 ${total} ${total}"`)
    expect(svg).toContain(`width="${total * 10}"`)
  })
  test('responsive omits width and height', () => {
    const root = (svg: string) => /^<svg[^>]*>/.exec(svg)?.[0] ?? ''
    expect(root(renderSVG('x', { responsive: true }))).not.toMatch(/\bwidth=|\bheight=/)
    expect(root(renderSVG('x'))).toMatch(/\bwidth=.*\bheight=/)
  })
  test('transparent background and invert', () => {
    expect(renderSVG('x', { background: 'transparent' })).not.toContain('<rect')
    expect(renderSVG('x', { background: null })).not.toContain('<rect')
    const inverted = renderSVG('x', { invert: true })
    expect(inverted).toContain('<rect width="29" height="29" fill="black"/>')
    expect(inverted).toContain('<path fill="white"')
  })
  test('escapes attribute values', () => {
    const svg = renderSVG('x', { foreground: '"><script>' })
    expect(svg).not.toContain('<script>')
    expect(svg).toContain('&quot;&gt;&lt;script&gt;')
  })
  test('path covers exactly the dark modules', () => {
    const qr = encodeQR('geometry check')
    const svg = renderSVG(qr, { border: 0 })
    const d = /d="([^"]*)"/.exec(svg)?.[1] ?? ''
    let area = 0
    for (const m of d.matchAll(/M\d+ \d+h(\d+)v1/g)) area += Number(m[1])
    expect(area).toBe(qr.data.flat().filter(Boolean).length)
  })
  test('barcode includes escaped human-readable text', () => {
    const svg = renderSVG(encodeBarcode('code128', 'A&B<C'))
    expect(svg).toContain('>A&amp;B&lt;C</text>')
    expect(renderSVG(encodeBarcode('code128', 'ABC'), { text: false })).not.toContain('<text')
  })
  test('EAN-13 prints three digit groups', () => {
    const svg = renderSVG(encodeBarcode('ean13', '5901234123457'))
    expect([...svg.matchAll(/<text[^>]*>([^<]*)<\/text>/g)].map((m) => m[1])).toEqual([
      '5',
      '901234',
      '123457',
    ])
  })
})

/** Minimal PNG reader used to check the encoder independently of the encoder's own code. */
function readPng(bytes: Uint8Array) {
  expect([...bytes.subarray(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10])
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const chunks: Record<string, Uint8Array> = {}
  const idat: Uint8Array[] = []
  for (let o = 8; o < bytes.length; ) {
    const len = view.getUint32(o)
    const type = String.fromCharCode(...bytes.subarray(o + 4, o + 8))
    const data = bytes.subarray(o + 8, o + 8 + len)
    // CRC check
    let c = 0xffffffff
    for (const b of bytes.subarray(o + 4, o + 8 + len)) {
      c ^= b
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    }
    expect(view.getUint32(o + 8 + len)).toBe((c ^ 0xffffffff) >>> 0)
    if (type === 'IDAT') idat.push(data)
    else chunks[type] = data
    o += 12 + len
  }
  const header = chunks.IHDR as Uint8Array
  const ihdr = new DataView(header.buffer, header.byteOffset)
  const width = ihdr.getUint32(0)
  const height = ihdr.getUint32(4)
  const raw = inflateSync(Buffer.concat(idat))
  const stride = 1 + Math.ceil(width / 8)
  const pixel = (x: number, y: number) =>
    ((raw[y * stride + 1 + (x >> 3)] as number) >> (7 - (x & 7))) & 1
  return { width, height, pixel, chunks, bitDepth: header[8], colorType: header[9] }
}

describe('PNG', () => {
  test('is a valid 1-bit indexed PNG whose pixels match the symbol', () => {
    const qr = encodeQR('png check', { ecc: 'Q' })
    const png = readPng(renderPNG(qr, { moduleSize: 3, border: 2 }))
    expect(png.bitDepth).toBe(1)
    expect(png.colorType).toBe(3)
    expect(png.width).toBe((qr.size + 4) * 3)
    expect(png.height).toBe(png.width)
    for (let y = 0; y < qr.size; y++) {
      for (let x = 0; x < qr.size; x++) {
        const expected = qr.data[y]?.[x] ? 1 : 0
        for (const [dx, dy] of [
          [0, 0],
          [2, 2],
          [1, 1],
        ] as const) {
          expect(png.pixel((x + 2) * 3 + dx, (y + 2) * 3 + dy)).toBe(expected)
        }
      }
    }
    expect(png.pixel(0, 0)).toBe(0) // quiet zone is light
  })
  test('palette follows the requested colours', () => {
    const png = readPng(renderPNG('x', { foreground: '#123456', background: '#abc' }))
    expect([...(png.chunks.PLTE as Uint8Array)]).toEqual([0xaa, 0xbb, 0xcc, 0x12, 0x34, 0x56])
    expect(png.chunks.tRNS).toBeUndefined()
  })
  test('transparent background adds a tRNS chunk', () => {
    const png = readPng(renderPNG('x', { background: 'transparent' }))
    expect([...(png.chunks.tRNS as Uint8Array)]).toEqual([0, 255])
  })
  test('large images span several deflate blocks', () => {
    const qr = encodeQR('x'.repeat(2000), { ecc: 'L' })
    const png = readPng(renderPNG(qr, { moduleSize: 10 }))
    expect(png.width).toBe((qr.size + 8) * 10)
    expect((png.width * png.height) / 8).toBeGreaterThan(65535)
  })
  test('barcodes are one row of bars stretched to the requested height', () => {
    const b = encodeBarcode('ean13', '5901234123457')
    const png = readPng(renderPNG(b, { moduleSize: 2, height: 30 }))
    expect(png.height).toBe(30)
    expect(png.width).toBe((95 + 20) * 2)
    expect(png.pixel(20, 0)).toBe(1) // first bar after the 10-module quiet zone
    expect(png.pixel(20, 29)).toBe(1)
  })
  test('rejects colours it cannot represent', () => {
    expect(() => renderPNG('x', { foreground: 'red' })).toThrow(/hex colour/)
  })
  test('data URLs', () => {
    expect(renderPNGDataURL('x')).toStartWith('data:image/png;base64,iVBORw0KGgo')
    expect(svgToDataURL(renderSVG('x'))).toStartWith('data:image/svg+xml;charset=utf-8,')
  })
})

describe('text renderers', () => {
  const qr = encodeQR('terminal')
  const total = qr.size + 8

  test('unicode: two characters per module, one line per row', () => {
    const lines = renderUnicode(qr).split('\n')
    expect(lines).toHaveLength(total)
    expect(lines.every((l) => l.length === total * 2)).toBe(true)
    expect(lines[0]).toBe('██'.repeat(total)) // light quiet zone
  })
  test('compact: two rows per line', () => {
    const lines = renderUnicodeCompact(qr).split('\n')
    expect(lines).toHaveLength(Math.ceil(total / 2))
    expect(lines.every((l) => l.length === total)).toBe(true)
  })
  test('compact ansi wraps lines in colour codes and flips the glyph meaning', () => {
    const ansi = renderUnicodeCompact(qr, { ansi: true }).split('\n')
    expect(ansi[0]).toStartWith('\x1b[30;107m')
    expect(ansi[0]).toEndWith('\x1b[0m')
    expect(ansi[0]).toContain(' ') // light quiet zone is a blank on white
  })
  test('ansi uses background colours and merges runs', () => {
    const first = renderANSI(qr).split('\n')[0] as string
    expect(first).toBe(`\x1b[107m${'  '.repeat(total)}\x1b[0m`)
  })
  test('invert swaps the quiet zone', () => {
    expect(renderUnicode(qr, { invert: true }).split('\n')[0]).toBe('  '.repeat(total))
  })
  test('custom glyphs', () => {
    const out = renderUnicode(qr, { darkChar: '#', lightChar: '.' })
    expect(new Set(out.replace(/\n/g, ''))).toEqual(new Set(['#', '.']))
  })
  test('barcodes render bars plus a centred caption', () => {
    const b = encodeBarcode('ean13', '5901234123457')
    const lines = renderUnicode(b, { height: 3 }).split('\n')
    expect(lines).toHaveLength(4)
    expect(lines[3]?.trim()).toBe('5901234123457')
    expect(renderUnicode(b, { height: 3, text: false }).split('\n')).toHaveLength(3)
    expect(renderUnicodeCompact(b, { height: 2 }).split('\n')).toHaveLength(3)
  })
})
