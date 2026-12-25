// Copyright (c) 2026 Xerobi Labs (https://xerobi.com)
// SPDX-License-Identifier: MIT
// Author: Anis Afifi

import { describe, expect, test } from 'bun:test'

import { BARCODE_TYPES, type BarcodeType, encodeBarcode } from '../src/index.ts'
import reference from './fixtures/barcode-reference.json'

//  -----------------------------------------------------------------------------------------------------

const bits = (type: BarcodeType, value: string, options = {}) =>
  encodeBarcode(type, value, options)
    .modules.map((m) => (m ? '1' : '0'))
    .join('')

describe('reference vectors', () => {
  // Bit patterns produced by the independent python-barcode encoder.
  for (const r of reference) {
    test(`${r.type} ${r.value}`, () => {
      expect(bits(r.type as BarcodeType, r.value)).toBe(r.bits)
    })
  }
})

describe('Interleaved 2 of 5', () => {
  test('structure: start 1010, stop 11101, 9 modules per digit', () => {
    // Verified to decode with zxing-cpp; python-barcode uses a different wide:narrow ratio.
    const m = bits('itf', '1234567890')
    expect(m).toHaveLength(4 + 10 * 9 + 5)
    expect(m.startsWith('1010')).toBe(true)
    expect(m.endsWith('11101')).toBe(true)
  })
  test('odd length is padded with a leading zero', () => {
    expect(encodeBarcode('itf', '123').text).toBe('0123')
  })
})

describe('check digits', () => {
  test('EAN-13 computes and verifies', () => {
    expect(encodeBarcode('ean13', '400638133393').text).toBe('4006381333931')
    expect(encodeBarcode('ean13', '4006381333931').text).toBe('4006381333931')
    expect(() => encodeBarcode('ean13', '4006381333932')).toThrow(/check digit/)
  })
  test('EAN-8, UPC-A, ITF-14', () => {
    expect(encodeBarcode('ean8', '9638507').text).toBe('96385074')
    expect(encodeBarcode('upca', '04210000526').text).toBe('042100005264')
    expect(encodeBarcode('itf14', '1234567890123').text).toBe('12345678901231')
  })
  test('UPC-E expands to UPC-A for the check digit', () => {
    expect(encodeBarcode('upce', '0425261').text).toBe('04252614')
    expect(encodeBarcode('upce', '04252614').text).toBe('04252614')
    expect(() => encodeBarcode('upce', '04252610')).toThrow(/check digit/)
    expect(() => encodeBarcode('upce', '2425261')).toThrow(/number system/)
  })
  test('Code 39 and ITF optional checksums', () => {
    expect(encodeBarcode('code39', 'CODE39', { checksum: true }).text).toBe('CODE39W')
    // check digit 4, then padded to an even length
    expect(encodeBarcode('itf', '12345678', { checksum: true }).text).toBe('0123456784')
  })
})

describe('UPC-E', () => {
  // Every compression rule (last digit 0-9) in both number systems. The expected check
  // digits were confirmed by decoding the symbols with zxing-cpp.
  const expected = [
    '01234505',
    '01234514',
    '01234523',
    '01234531',
    '01234543',
    '01234558',
    '01234565',
    '01234572',
    '01234589',
    '01234596',
    '11234502',
    '11234511',
    '11234520',
    '11234538',
    '11234540',
    '11234555',
    '11234562',
    '11234579',
    '11234586',
    '11234593',
  ]
  for (const text of expected) {
    test(`${text.slice(0, 7)} -> check digit ${text[7]}`, () => {
      expect(encodeBarcode('upce', text.slice(0, 7)).text).toBe(text)
      expect(encodeBarcode('upce', text).text).toBe(text)
    })
  }
  test('6 digits assume number system 0', () => {
    expect(encodeBarcode('upce', '123453').text).toBe('01234531')
  })
})

describe('geometry', () => {
  test('standard module counts', () => {
    expect(encodeBarcode('ean13', '5901234123457').modules).toHaveLength(95)
    expect(encodeBarcode('ean8', '96385074').modules).toHaveLength(67)
    expect(encodeBarcode('upca', '042100005264').modules).toHaveLength(95)
    expect(encodeBarcode('upce', '04252614').modules).toHaveLength(51)
  })
  test('every symbol starts and ends with a bar', () => {
    const samples: Array<[BarcodeType, string]> = [
      ['code128', 'abc'],
      ['code39', 'ABC'],
      ['code93', 'ABC'],
      ['ean13', '5901234123457'],
      ['ean8', '96385074'],
      ['upca', '042100005264'],
      ['upce', '04252614'],
      ['itf', '1234'],
      ['itf14', '12345678901231'],
      ['codabar', '1234'],
    ]
    for (const [type, value] of samples) {
      const { modules } = encodeBarcode(type, value)
      expect(modules[0]).toBe(true)
      expect(modules[modules.length - 1]).toBe(true)
    }
  })
  test('EAN-13 labels sit in the right place', () => {
    const b = encodeBarcode('ean13', '5901234123457')
    expect(b.labels.map((l) => l.text)).toEqual(['5', '901234', '123457'])
    expect(b.guards).toEqual([
      [0, 3],
      [45, 50],
      [92, 95],
    ])
  })
})

describe('Code 128 set switching', () => {
  const symbols = (value: string) => (encodeBarcode('code128', value).modules.length - 13) / 11 // minus stop

  test('even digit strings use set C (half the symbols)', () => {
    // start + 5 pairs + checksum
    expect(symbols('0123456789')).toBe(7)
  })
  test('odd digit strings stay compact', () => {
    // start + 2 pairs + latch + 1 digit + checksum is the minimum
    expect(symbols('12345')).toBe(6)
  })
  test('lowercase uses set B, control characters set A', () => {
    expect(symbols('abc')).toBe(5) // start B + 3 + checksum
    expect(symbols('\tA')).toBe(4) // start A + 2 + checksum
  })
  test('rejects non-ASCII and empty input', () => {
    expect(() => encodeBarcode('code128', 'é')).toThrow(RangeError)
    expect(() => encodeBarcode('code128', '')).toThrow(RangeError)
  })
})

describe('validation', () => {
  test('digits-only symbologies', () => {
    expect(() => encodeBarcode('ean13', '12345')).toThrow(/12 or 13/)
    expect(() => encodeBarcode('ean13', 'abcdefghijkl')).toThrow(/digits/)
    expect(() => encodeBarcode('itf', '12ab')).toThrow(RangeError)
  })
  test('character sets', () => {
    expect(() => encodeBarcode('code39', 'lower')).toThrow(/code128/)
    expect(() => encodeBarcode('code93', 'lower')).toThrow(/code128/)
    expect(() => encodeBarcode('codabar', 'AB')).not.toThrow()
    expect(() => encodeBarcode('codabar', '12*4')).toThrow(RangeError)
  })
  test('unknown type', () => {
    expect(() => encodeBarcode('nope' as BarcodeType, '1')).toThrow(/Unknown barcode type/)
  })
  test('every advertised type is implemented', () => {
    const sample: Record<BarcodeType, string> = {
      code128: 'Ab1',
      code39: 'AB1',
      code93: 'AB1',
      ean13: '5901234123457',
      ean8: '96385074',
      upca: '042100005264',
      upce: '04252614',
      itf: '1234',
      itf14: '12345678901231',
      codabar: '1234',
    }
    for (const type of BARCODE_TYPES) expect(encodeBarcode(type, sample[type]).kind).toBe('barcode')
  })
})
