// Copyright (c) 2026 Xerobi Labs (https://xerobi.com)
// SPDX-License-Identifier: MIT
// Author: Anis Afifi

import {
  type EncodedBarcode,
  gs1CheckDigit,
  requireDigits,
  widthsToModules,
  withGs1CheckDigit,
} from './common.ts'

//  -----------------------------------------------------------------------------------------------------

/** Narrow/wide patterns of the five elements of each digit. */
export const ITF_PATTERNS = [
  'nnwwn',
  'wnnnw',
  'nwnnw',
  'wwnnn',
  'nnwnw',
  'wnwnn',
  'nwwnn',
  'nnnww',
  'wnnwn',
  'nwnwn',
]
const WIDE = 3

/** Options for Interleaved 2 of 5. */
export interface ItfOptions {
  /** Append a mod-10 check digit. */
  checksum?: boolean
}

function encodeDigits(text: string): EncodedBarcode {
  const widths: number[] = [1, 1, 1, 1] // start: narrow bar, space, bar, space
  for (let i = 0; i < text.length; i += 2) {
    const bars = ITF_PATTERNS[Number(text[i])] as string
    const spaces = ITF_PATTERNS[Number(text[i + 1])] as string
    for (let k = 0; k < 5; k++) {
      widths.push(bars[k] === 'w' ? WIDE : 1, spaces[k] === 'w' ? WIDE : 1)
    }
  }
  widths.push(WIDE, 1, 1) // stop: wide bar, narrow space, narrow bar
  return { text, modules: widthsToModules(widths) }
}

/**
 * Interleaved 2 of 5: digits only, in pairs. Odd-length input is padded with a leading zero.
 */
export function encodeItf(value: string, options: ItfOptions = {}): EncodedBarcode {
  let digits = requireDigits(
    value,
    'itf',
    Array.from({ length: 80 }, (_, i) => i + 1),
  )
  if (options.checksum) digits += gs1CheckDigit(digits)
  if (digits.length % 2 === 1) digits = `0${digits}`
  return encodeDigits(digits)
}

/**
 * ITF-14 (shipping-carton code): 13 digits + generated check digit, or 14 digits with the
 * check digit verified. Bearer bars are not drawn.
 */
export function encodeItf14(value: string): EncodedBarcode {
  const digits = requireDigits(value, 'itf14', [13, 14])
  return encodeDigits(withGs1CheckDigit(digits, 13, 'itf14'))
}
