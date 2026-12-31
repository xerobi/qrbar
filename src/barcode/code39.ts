// Copyright (c) 2026 Xerobi Labs (https://xerobi.com)
// SPDX-License-Identifier: MIT
// Author: Anis Afifi

import { type EncodedBarcode, fail, widthsToModules } from './common.ts'

//  -----------------------------------------------------------------------------------------------------

/** Narrow (n) / wide (w) pattern of 9 elements: bar, space, bar, … */
export const CODE39_PATTERNS: Readonly<Record<string, string>> = {
  '0': 'nnnwwnwnn',
  '1': 'wnnwnnnnw',
  '2': 'nnwwnnnnw',
  '3': 'wnwwnnnnn',
  '4': 'nnnwwnnnw',
  '5': 'wnnwwnnnn',
  '6': 'nnwwwnnnn',
  '7': 'nnnwnnwnw',
  '8': 'wnnwnnwnn',
  '9': 'nnwwnnwnn',
  A: 'wnnnnwnnw',
  B: 'nnwnnwnnw',
  C: 'wnwnnwnnn',
  D: 'nnnnwwnnw',
  E: 'wnnnwwnnn',
  F: 'nnwnwwnnn',
  G: 'nnnnnwwnw',
  H: 'wnnnnwwnn',
  I: 'nnwnnwwnn',
  J: 'nnnnwwwnn',
  K: 'wnnnnnnww',
  L: 'nnwnnnnww',
  M: 'wnwnnnnwn',
  N: 'nnnnwnnww',
  O: 'wnnnwnnwn',
  P: 'nnwnwnnwn',
  Q: 'nnnnnnwww',
  R: 'wnnnnnwwn',
  S: 'nnwnnnwwn',
  T: 'nnnnwnwwn',
  U: 'wwnnnnnnw',
  V: 'nwwnnnnnw',
  W: 'wwwnnnnnn',
  X: 'nwnnwnnnw',
  Y: 'wwnnwnnnn',
  Z: 'nwwnwnnnn',
  '-': 'nwnnnnwnw',
  '.': 'wwnnnnwnn',
  ' ': 'nwwnnnwnn',
  $: 'nwnwnwnnn',
  '/': 'nwnwnnnwn',
  '+': 'nwnnnwnwn',
  '%': 'nnnwnwnwn',
  '*': 'nwnnwnwnn',
}

/** Characters that Code 39 encodes, in checksum order. */
export const CODE39_CHARSET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ-. $/+%'
const WIDE = 3

/** Options for Code 39. */
export interface Code39Options {
  /** Append a modulo-43 check character. */
  checksum?: boolean
}

/** Code 39: digits, uppercase A-Z and `- . space $ / + %`. */
export function encodeCode39(value: string, options: Code39Options = {}): EncodedBarcode {
  if (typeof value !== 'string' || value === '') fail('code39: value must not be empty')
  for (const ch of value) {
    if (!CODE39_CHARSET.includes(ch)) {
      fail(
        `code39: unsupported character "${ch}" (allowed: 0-9 A-Z - . space $ / + %). ` +
          'Use code128 for lowercase or other characters.',
      )
    }
  }
  let text = value
  if (options.checksum) {
    let sum = 0
    for (const ch of value) sum += CODE39_CHARSET.indexOf(ch)
    text += CODE39_CHARSET[sum % 43]
  }

  const modules: boolean[] = []
  const symbols = `*${text}*`
  for (let i = 0; i < symbols.length; i++) {
    const widths = Array.from(CODE39_PATTERNS[symbols[i] as string] as string, (c) =>
      c === 'w' ? WIDE : 1,
    )
    widthsToModules(widths, modules)
    if (i < symbols.length - 1) modules.push(false) // inter-character gap
  }
  return { text, modules }
}
