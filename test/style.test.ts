// Copyright (c) 2026 Xerobi Labs (https://xerobi.com)
// SPDX-License-Identifier: MIT
// Author: Anis Afifi

import { describe, expect, test } from 'bun:test'
import { inflateSync } from 'node:zlib'

import {
  DOT_STYLES,
  decodePNG,
  decodeQR,
  encodeBarcode,
  encodeQR,
  renderPNG,
  renderSVG,
} from '../src/index.ts'
import { zlibCompress } from '../src/render/deflate.ts'
import { rng } from './helpers.ts'

//  -----------------------------------------------------------------------------------------------------

/** A solid square logo, the worst case for a reader. */
const logo = {
  data: new Uint8Array(64 * 64 * 4).map((_, i) => (i % 4 === 3 ? 255 : 40)),
  width: 64,
  height: 64,
}
const read = async (png: Uint8Array) => decodeQR(await decodePNG(png))?.text
const TEXT = 'https://xerobi.com/qrbar?ref=styled-code-test'

describe('styled QR codes', () => {
  for (const style of DOT_STYLES) {
    test(`${style} reads back, with and without a logo`, async () => {
      const options = { dotStyle: style, cornerStyle: style, cornerDotStyle: style, moduleSize: 8 }
      expect(await read(renderPNG(TEXT, options))).toBe(TEXT)
      expect(await read(renderPNG(TEXT, { ...options, logo: { image: logo } }))).toBe(TEXT)
      expect(renderSVG(TEXT, options)).toStartWith('<svg')
    })
  }

  test('corner and background colours reach both outputs', async () => {
    const options = {
      background: '#fff4e6',
      foreground: '#111111',
      cornerColor: '#b00020',
      cornerDotColor: '#003366',
    }
    const svg = renderSVG('colours', options)
    for (const colour of Object.values(options)) expect(svg).toContain(`fill="${colour}"`)

    const image = await decodePNG(renderPNG('colours', { ...options, moduleSize: 4 }))
    const pixel = (x: number, y: number) => [
      ...image.data.slice((y * image.width + x) * 4).slice(0, 3),
    ]
    expect(pixel(0, 0)).toEqual([0xff, 0xf4, 0xe6])
    expect(pixel(16, 16)).toEqual([0xb0, 0x00, 0x20]) // ring
    expect(pixel(30, 30)).toEqual([0x00, 0x33, 0x66]) // centre
  })

  test('default output is unchanged by square styles', () => {
    expect(renderSVG('x', { dotStyle: 'square', cornerStyle: 'square' })).toBe(renderSVG('x'))
  })

  test('logo: SVG image element, escaped, with ECC H for raw text', () => {
    const svg = renderSVG(TEXT, { logo: { src: 'https://x.co/a.png?a=1&b="', background: '#fff' } })
    expect(svg).toContain('<image ')
    expect(svg).toContain('a=1&amp;b=&quot;')
    expect(svg).toContain(`viewBox="0 0 ${encodeQR(TEXT, { ecc: 'H' }).size + 8} `)
  })

  test('refuses logos that would break scanning', () => {
    expect(() => renderSVG('x', { logo: { src: 'a', size: 0.6 } })).toThrow(/too large/)
    expect(() => renderSVG(encodeQR(TEXT, { ecc: 'L' }), { logo: { src: 'a' } })).toThrow(
      /too large/,
    )
  })

  test('rejects unknown styles and styled barcodes', () => {
    expect(() => renderSVG('x', { dotStyle: 'star' as never })).toThrow(/dotStyle/)
    const bar = encodeBarcode('code128', 'A')
    expect(() => renderSVG(bar, { dotStyle: 'dots' })).toThrow(/QR codes only/)
    expect(() => renderPNG(bar, { logo: { image: logo } })).toThrow(/QR codes only/)
  })

  test('the compressor produces valid zlib streams', () => {
    const random = rng(7)
    for (const length of [0, 1, 2, 300, 70000]) {
      const data = new Uint8Array(length).map((_, i) => (i % 1000 < 500 ? 9 : random() * 256))
      let a = 1
      let b = 0
      for (const byte of data) {
        a = (a + byte) % 65521
        b = (b + a) % 65521
      }
      const packed = zlibCompress(data, [4, 400], ((b << 16) | a) >>> 0)
      expect(new Uint8Array(inflateSync(packed))).toEqual(data)
    }
  })
})

test('a logo on very short text picks a symbol with room for it', async () => {
  expect(await read(renderPNG('hi', { logo: { image: logo } }))).toBe('hi')
})

test('logo.radius rounds the logo corners', async () => {
  const at = async (radius: number) => {
    const png = await decodePNG(renderPNG(TEXT, { moduleSize: 10, logo: { image: logo, radius } }))
    const qr = encodeQR(TEXT, { ecc: 'H' })
    const corner = Math.ceil((4 + qr.size * 0.4) * 10) + 1
    return png.data[(corner * png.width + corner) * 4]
  }
  expect(await at(0)).toBe(40) // logo colour
  expect(await at(0.5)).toBe(255) // cut away
  expect(renderSVG(TEXT, { logo: { src: 'a' } })).toContain('<clipPath id="qrbar-logo-')
  expect(renderSVG(TEXT, { logo: { src: 'a', radius: 0 } })).not.toContain('clipPath')
  expect(() => renderSVG(TEXT, { logo: { src: 'a', radius: 0.6 } })).toThrow(/radius/)
})
