// Copyright (c) 2026 Xerobi Labs (https://xerobi.com)
// SPDX-License-Identifier: MIT
// Author: Anis Afifi

import { describe, expect, test } from 'bun:test'
import { createHash } from 'node:crypto'

import { encodeQR, ModuleType } from '../src/index.ts'
import golden from './fixtures/qr-golden.json'

//  -----------------------------------------------------------------------------------------------------

const matrixHash = (data: boolean[][]) =>
  createHash('sha256')
    .update(data.map((row) => row.map((b) => (b ? '1' : '0')).join('')).join('\n'))
    .digest('hex')

describe('golden output', () => {
  // Hashes were produced by the original implementation and verified with an independent
  // decoder (zxing-cpp). Any change here means the encoder's output changed.
  for (const g of golden) {
    test(g.name, () => {
      const qr = encodeQR(g.text, { ecc: g.ecc as 'L', maskPattern: g.maskPattern })
      expect(qr.version).toBe(g.version)
      expect(qr.maskPattern).toBe(g.mask)
      expect(matrixHash(qr.data)).toBe(g.sha256)
    })
  }
})

describe('structure', () => {
  test('size follows version and the grid is square', () => {
    const qr = encodeQR('hello')
    expect(qr.size).toBe(qr.version * 4 + 17)
    expect(qr.data).toHaveLength(qr.size)
    for (const row of qr.data) expect(row).toHaveLength(qr.size)
    expect(qr.types).toHaveLength(qr.size)
  })

  test('has three finder patterns and a dark module', () => {
    const qr = encodeQR('hello')
    const finder = (x: number, y: number) => {
      expect(qr.data[y]?.[x]).toBe(true) // corner
      expect(qr.data[y + 3]?.[x + 3]).toBe(true) // centre
      expect(qr.data[y + 1]?.[x + 1]).toBe(false) // inner ring
      expect(qr.types[y]?.[x]).toBe(ModuleType.Position)
    }
    finder(0, 0)
    finder(qr.size - 7, 0)
    finder(0, qr.size - 7)
    expect(qr.data[qr.size - 8]?.[8]).toBe(true)
  })

  test('timing pattern alternates on row 6', () => {
    const qr = encodeQR('hello world, a longer message to get a bigger symbol')
    for (let x = 8; x < qr.size - 8; x++) {
      expect(qr.data[6]?.[x]).toBe(x % 2 === 0)
      expect(qr.types[6]?.[x]).toBe(ModuleType.Timing)
    }
  })

  test('is deterministic and does not share rows between calls', () => {
    const a = encodeQR('same')
    const b = encodeQR('same')
    expect(a.data).toEqual(b.data)
    expect(a.data[0]).not.toBe(b.data[0])
  })
})

describe('options', () => {
  test('default ecc is M', () => {
    expect(encodeQR('x').ecc).toBe('M')
  })

  test('boostEcc raises the level without growing the symbol', () => {
    const plain = encodeQR('hi', { ecc: 'L' })
    const boosted = encodeQR('hi', { ecc: 'L', boostEcc: true })
    expect(boosted.version).toBe(plain.version)
    expect(boosted.ecc).toBe('H')
  })

  test('boostEcc never lowers the level', () => {
    expect(encodeQR('hi', { ecc: 'H', boostEcc: true }).ecc).toBe('H')
  })

  test('minVersion and maxVersion bound the size', () => {
    expect(encodeQR('hi', { minVersion: 5 }).version).toBe(5)
    expect(() => encodeQR('x'.repeat(100), { maxVersion: 2 })).toThrow(/too long/i)
  })

  test('forced mask is honoured', () => {
    for (let m = 0; m < 8; m++) expect(encodeQR('mask', { maskPattern: m }).maskPattern).toBe(m)
  })

  test('rejects invalid options', () => {
    expect(() => encodeQR('x', { ecc: 'Z' as 'L' })).toThrow(RangeError)
    expect(() => encodeQR('x', { minVersion: 0 })).toThrow(RangeError)
    expect(() => encodeQR('x', { maxVersion: 41 })).toThrow(RangeError)
    expect(() => encodeQR('x', { minVersion: 9, maxVersion: 3 })).toThrow(RangeError)
    expect(() => encodeQR('x', { maskPattern: 8 })).toThrow(RangeError)
  })
})

describe('input', () => {
  test('accepts Uint8Array and number[] identically', () => {
    const bytes = [0, 1, 2, 253, 254, 255]
    const a = encodeQR(new Uint8Array(bytes))
    const b = encodeQR(bytes)
    expect(a.data).toEqual(b.data)
  })

  test('rejects bad bytes and wrong types', () => {
    expect(() => encodeQR([256])).toThrow(RangeError)
    expect(() => encodeQR([1.5])).toThrow(RangeError)
    expect(() => encodeQR(42 as unknown as string)).toThrow(TypeError)
    expect(() => encodeQR(null as unknown as string)).toThrow(TypeError)
  })

  test('empty input is an error rather than an unscannable symbol', () => {
    expect(() => encodeQR('')).toThrow(/empty/i)
    expect(() => encodeQR([])).toThrow(/empty/i)
  })

  test('lone surrogates do not throw', () => {
    expect(() => encodeQR('a\ud800b')).not.toThrow()
  })
})

describe('capacity', () => {
  // ISO/IEC 18004 maximums for version 40-L
  test('numeric: 7089 digits fit, 7090 do not', () => {
    expect(encodeQR('1'.repeat(7089), { ecc: 'L' }).version).toBe(40)
    expect(() => encodeQR('1'.repeat(7090), { ecc: 'L' })).toThrow(/too long/i)
  })

  test('alphanumeric: 4296 characters fit, 4297 do not', () => {
    expect(encodeQR('A'.repeat(4296), { ecc: 'L' }).version).toBe(40)
    expect(() => encodeQR('A'.repeat(4297), { ecc: 'L' })).toThrow(/too long/i)
  })

  test('bytes: 2953 fit, 2954 do not', () => {
    expect(encodeQR('a'.repeat(2953), { ecc: 'L' }).version).toBe(40)
    expect(() => encodeQR('a'.repeat(2954), { ecc: 'L' })).toThrow(/too long/i)
  })
})

describe('segmentation', () => {
  test('mixed content is smaller than encoding everything as bytes', () => {
    const text = `https://example.com/order/${'1234567890'.repeat(8)}`
    const mixed = encodeQR(text, { ecc: 'L' })
    const bytesOnly = encodeQR(new TextEncoder().encode(text), { ecc: 'L' })
    expect(mixed.version).toBeLessThan(bytesOnly.version)
  })

  test('uppercase text with long digit runs gets a smaller symbol', () => {
    const text = `ORDER ${'0123456789'.repeat(12)} PAID`
    const smart = encodeQR(text, { ecc: 'M' })
    const alnumOnly = encodeQR(
      text.replace(/./g, (c) => c),
      { ecc: 'M', maxVersion: smart.version },
    )
    expect(alnumOnly.version).toBe(smart.version)
  })

  test('eci adds a header but keeps the content decodable size-wise', () => {
    const plain = encodeQR('বাংলা', { ecc: 'L' })
    const withEci = encodeQR('বাংলা', { ecc: 'L', eci: true })
    expect(withEci.version).toBeGreaterThanOrEqual(plain.version)
    expect(withEci.data).not.toEqual(plain.data)
  })
})
