// Copyright (c) 2026 Xerobi Labs (https://xerobi.com)
// SPDX-License-Identifier: MIT
// Author: Anis Afifi

import { describe, expect, test } from 'bun:test'

import { CODE128_PATTERNS } from '../src/barcode/code128.ts'
import { decodeBarcode, decodeQR, encodeQR, type QrOptions } from '../src/index.ts'
import { rasterize, rasterizeBars } from './helpers.ts'

//  -----------------------------------------------------------------------------------------------------

const read = (data: string | Uint8Array, options: QrOptions) =>
  decodeQR(rasterize(encodeQR(data, options).data, 4))

/** Code 128 bars from symbol values (start code first); checksum and stop are added. */
function code128(values: number[]) {
  const sum = values.reduce((total, v, i) => total + v * Math.max(1, i), 0)
  const widths = [...values, sum % 103, 106].map((v) => CODE128_PATTERNS[v]).join('')
  const modules = Array.from(widths).flatMap((w, i) => Array<boolean>(Number(w)).fill(i % 2 === 0))
  return decodeBarcode(rasterizeBars(modules, 3, 40))
}

describe('FNC1', () => {
  const cases = [
    '0109506000134352',
    '010950600013435210ABC123\x1d21XYZ',
    '10A%B%%C\x1d21%',
    '10lower case\x1d21x%y',
    `91${'AB%\x1d12345678'.repeat(20)}`,
  ]
  for (const raw of cases) {
    test(`round trip ${JSON.stringify(raw.slice(0, 30))}`, () => {
      const scan = read(raw, { fnc1: true })
      expect(scan?.text).toBe(raw)
      expect(scan?.symbology).toBe(']Q3')
    })
  }

  test('bytes, ECI and plain symbols', () => {
    expect(read(new TextEncoder().encode('10A\x1d21B'), { fnc1: true })?.symbology).toBe(']Q3')
    expect(read('10A', { fnc1: true, eci: true })?.symbology).toBe(']Q4')
    expect(read('50%', {})).toMatchObject({ text: '50%', symbology: ']Q1' })
    expect(read('é', { eci: true })?.symbology).toBe(']Q2')
  })

  test('GS1-128 is reported and keeps its separators', () => {
    // Start C, FNC1, 10 12, FNC1, 21 34
    expect(code128([105, 102, 10, 12, 102, 21, 34])).toMatchObject({
      text: '1012\x1d2134',
      symbology: ']C1',
    })
    expect(code128([105, 10, 12])).toMatchObject({ text: '1012', symbology: ']C0' })
  })
})
