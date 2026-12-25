// Copyright (c) 2026 Xerobi Labs (https://xerobi.com)
// SPDX-License-Identifier: MIT
// Author: Anis Afifi

import {
  bitsToModules,
  type EncodedBarcode,
  fail,
  gs1CheckDigit,
  requireDigits,
  withGs1CheckDigit,
} from './common.ts'

//  -----------------------------------------------------------------------------------------------------

/** Left-hand "odd parity" (L) encodings of the digits 0-9. */
export const EAN_L = [
  '0001101',
  '0011001',
  '0010011',
  '0111101',
  '0100011',
  '0110001',
  '0101111',
  '0111011',
  '0110111',
  '0001011',
]
const invert = (bits: string) => bits.replace(/[01]/g, (b) => (b === '0' ? '1' : '0'))
/** Right-hand (R) encodings: the complement of L. */
export const EAN_R = EAN_L.map(invert)
/** Left-hand "even parity" (G) encodings: R reversed. */
export const EAN_G = EAN_R.map((bits) => [...bits].reverse().join(''))

/** Parity of the six left digits of an EAN-13, selected by its first digit. */
export const EAN13_PARITY = [
  'LLLLLL',
  'LLGLGG',
  'LLGGLG',
  'LLGGGL',
  'LGLLGG',
  'LGGLLG',
  'LGGGLL',
  'LGLGLG',
  'LGLGGL',
  'LGGLGL',
]
/** Parity of a UPC-E's six digits for number system 0, selected by the check digit (O=L, E=G). */
export const UPCE_PARITY = [
  'EEEOOO',
  'EEOEOO',
  'EEOOEO',
  'EEOOOE',
  'EOEEOO',
  'EOOEEO',
  'EOOOEE',
  'EOEOEO',
  'EOEOOE',
  'EOOEOE',
]

const START_END = '101'
const CENTER = '01010'

function digitBits(digit: string, parity: 'L' | 'G' | 'R'): string {
  const d = Number(digit)
  return (parity === 'L' ? EAN_L : parity === 'G' ? EAN_G : EAN_R)[d] as string
}

/** EAN-13 (12 digits + generated check digit, or 13 digits with the check digit verified). */
export function encodeEan13(value: string): EncodedBarcode {
  const text = withGs1CheckDigit(requireDigits(value, 'ean13', [12, 13]), 12, 'ean13')
  const parity = EAN13_PARITY[Number(text[0])] as string
  let bits = START_END
  for (let i = 0; i < 6; i++) bits += digitBits(text[i + 1] as string, parity[i] as 'L' | 'G')
  bits += CENTER
  for (let i = 7; i < 13; i++) bits += digitBits(text[i] as string, 'R')
  bits += START_END
  return {
    text,
    modules: bitsToModules(bits),
    labels: [
      { text: text.slice(0, 1), start: -7, end: -1 },
      { text: text.slice(1, 7), start: 3, end: 45 },
      { text: text.slice(7), start: 50, end: 92 },
    ],
    guards: [
      [0, 3],
      [45, 50],
      [92, 95],
    ],
  }
}

/** EAN-8 (7 digits + generated check digit, or 8 digits with the check digit verified). */
export function encodeEan8(value: string): EncodedBarcode {
  const text = withGs1CheckDigit(requireDigits(value, 'ean8', [7, 8]), 7, 'ean8')
  let bits = START_END
  for (let i = 0; i < 4; i++) bits += digitBits(text[i] as string, 'L')
  bits += CENTER
  for (let i = 4; i < 8; i++) bits += digitBits(text[i] as string, 'R')
  bits += START_END
  return {
    text,
    modules: bitsToModules(bits),
    labels: [
      { text: text.slice(0, 4), start: 3, end: 31 },
      { text: text.slice(4), start: 36, end: 64 },
    ],
    guards: [
      [0, 3],
      [31, 36],
      [64, 67],
    ],
  }
}

/** UPC-A (11 digits + generated check digit, or 12 digits with the check digit verified). */
export function encodeUpcA(value: string): EncodedBarcode {
  const text = withGs1CheckDigit(requireDigits(value, 'upca', [11, 12]), 11, 'upca')
  let bits = START_END
  for (let i = 0; i < 6; i++) bits += digitBits(text[i] as string, 'L')
  bits += CENTER
  for (let i = 6; i < 12; i++) bits += digitBits(text[i] as string, 'R')
  bits += START_END
  return {
    text,
    modules: bitsToModules(bits),
    labels: [
      { text: text.slice(0, 1), start: -7, end: -1 },
      { text: text.slice(1, 6), start: 10, end: 45 },
      { text: text.slice(6, 11), start: 50, end: 85 },
      { text: text.slice(11), start: 96, end: 102 },
    ],
    // guards plus the first and last digit groups, which UPC-A also extends
    guards: [
      [0, 10],
      [45, 50],
      [85, 95],
    ],
  }
}

/** Expands a UPC-E number (system + 6 digits) to its 11-digit UPC-A form, without check digit. */
export function upceToUpcaBody(system: string, six: string): string {
  const [d1, d2, d3, d4, d5, d6] = six as unknown as string[]
  switch (d6) {
    case '0':
    case '1':
    case '2':
      return `${system}${d1}${d2}${d6}0000${d3}${d4}${d5}`
    case '3':
      return `${system}${d1}${d2}${d3}00000${d4}${d5}`
    case '4':
      return `${system}${d1}${d2}${d3}${d4}00000${d5}`
    default:
      return `${system}${d1}${d2}${d3}${d4}${d5}0000${d6}`
  }
}

/**
 * UPC-E, the compressed 8-digit form of UPC-A. Pass 6 digits (number system 0 assumed),
 * 7 digits (system + 6), or 8 digits (system + 6 + check digit, verified).
 */
export function encodeUpcE(value: string): EncodedBarcode {
  const digits = requireDigits(value, 'upce', [6, 7, 8])
  const system = digits.length === 6 ? '0' : (digits[0] as string)
  if (system !== '0' && system !== '1') fail('upce: number system must be 0 or 1')
  const six = digits.length === 6 ? digits : digits.slice(1, 7)
  const expected = gs1CheckDigit(upceToUpcaBody(system, six))
  if (digits.length === 8 && Number(digits[7]) !== expected) {
    fail(`upce: invalid check digit (expected ${expected}, got ${digits[7]})`)
  }
  const text = `${system}${six}${expected}`

  // Parity table is for system 0; system 1 uses the inverse pattern.
  const parity = [...(UPCE_PARITY[expected] as string)]
    .map((p) => (system === '0' ? p : p === 'E' ? 'O' : 'E'))
    .join('')
  let bits = START_END
  for (let i = 0; i < 6; i++) {
    bits += digitBits(six[i] as string, parity[i] === 'E' ? 'G' : 'L')
  }
  bits += '010101'
  return {
    text,
    modules: bitsToModules(bits),
    labels: [
      { text: system, start: -7, end: -1 },
      { text: six, start: 3, end: 45 },
      { text: String(expected), start: 52, end: 58 },
    ],
    guards: [
      [0, 3],
      [45, 51],
    ],
  }
}
