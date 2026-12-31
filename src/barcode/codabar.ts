// Copyright (c) 2026 Xerobi Labs (https://xerobi.com)
// SPDX-License-Identifier: MIT
// Author: Anis Afifi

import { type EncodedBarcode, fail, widthsToModules } from './common.ts'

//  -----------------------------------------------------------------------------------------------------

/** Characters that Codabar encodes. */
export const CODABAR_CHARSET = '0123456789-$:/.+ABCD'
/** 7 elements per character (bar, space, …); a set bit is a wide element. */
export const CODABAR_PATTERNS = [
  0x03, 0x06, 0x09, 0x60, 0x12, 0x42, 0x21, 0x24, 0x30, 0x48, 0x0c, 0x18, 0x45, 0x51, 0x54, 0x15,
  0x1a, 0x29, 0x0b, 0x0e,
]
const WIDE = 3

/**
 * Codabar: digits and `- $ : / . +`, framed by a start and stop character (A-D).
 * If the value does not already begin and end with A-D, `A` and `B` are added.
 */
export function encodeCodabar(value: string): EncodedBarcode {
  if (typeof value !== 'string' || value === '') fail('codabar: value must not be empty')
  const upper = value.toUpperCase()
  const framed = /^[A-D].*[A-D]$/.test(upper) && upper.length >= 2
  const text = framed ? upper : `A${upper}B`
  for (const ch of text) {
    if (!CODABAR_CHARSET.includes(ch)) {
      fail(`codabar: unsupported character "${ch}" (allowed: 0-9 - $ : / . + and A-D)`)
    }
  }
  const modules: boolean[] = []
  for (let i = 0; i < text.length; i++) {
    const bits = CODABAR_PATTERNS[CODABAR_CHARSET.indexOf(text[i] as string)] as number
    const widths = Array.from({ length: 7 }, (_, k) => ((bits >> (6 - k)) & 1 ? WIDE : 1))
    widthsToModules(widths, modules)
    if (i < text.length - 1) modules.push(false) // inter-character gap
  }
  return { text, modules }
}
