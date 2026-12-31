// Copyright (c) 2026 Xerobi Labs (https://xerobi.com)
// SPDX-License-Identifier: MIT
// Author: Anis Afifi

import { encodeCodabar } from './codabar.ts'
import { encodeCode39 } from './code39.ts'
import { encodeCode93 } from './code93.ts'
import { encodeCode128 } from './code128.ts'
import type { BarcodeLabel, EncodedBarcode } from './common.ts'
import { fail } from './common.ts'
import { encodeEan8, encodeEan13, encodeUpcA, encodeUpcE } from './ean.ts'
import { encodeItf, encodeItf14 } from './itf.ts'

//  -----------------------------------------------------------------------------------------------------

export type { BarcodeLabel }

/** The supported barcode symbologies. */
export const BARCODE_TYPES = [
  'code128',
  'code39',
  'code93',
  'ean13',
  'ean8',
  'upca',
  'upce',
  'itf',
  'itf14',
  'codabar',
] as const

/** Name of a barcode symbology. */
export type BarcodeType = (typeof BARCODE_TYPES)[number]

/** Options for `encodeBarcode`. */
export interface BarcodeOptions {
  /**
   * Append a check character. Applies to `code39` (modulo 43) and `itf` (modulo 10).
   * EAN, UPC, ITF-14 and Code 93 always include their check digits; Code 128 always
   * includes its own.
   */
  checksum?: boolean
}

/** An encoded barcode. */
export interface BarcodeResult {
  /** Always `barcode`. */
  readonly kind: 'barcode'
  /** Symbology used. */
  readonly type: BarcodeType
  /** The value that was requested. */
  readonly value: string
  /** The data actually encoded, including any generated check digit or padding. */
  readonly text: string
  /** `modules[x]` is `true` for a bar. Excludes the quiet zone. */
  readonly modules: boolean[]
  /** Human-readable text groups and where they sit under the bars. */
  readonly labels: BarcodeLabel[]
  /** Module ranges `[start, end)` whose bars extend down through the text (EAN/UPC guards). */
  readonly guards: Array<[number, number]>
}

/**
 * Encodes `value` as a linear barcode and returns its bar/space pattern.
 *
 * @throws {RangeError} if the value cannot be represented in the chosen symbology
 *   (wrong length, unsupported characters, bad check digit).
 */
export function encodeBarcode(
  type: BarcodeType,
  value: string,
  options: BarcodeOptions = {},
): BarcodeResult {
  if (typeof value !== 'string') throw new TypeError(`Expected a string, got ${typeof value}`)
  let encoded: EncodedBarcode
  switch (type) {
    case 'code128':
      encoded = encodeCode128(value)
      break
    case 'code39':
      encoded = encodeCode39(value, options)
      break
    case 'code93':
      encoded = encodeCode93(value)
      break
    case 'ean13':
      encoded = encodeEan13(value)
      break
    case 'ean8':
      encoded = encodeEan8(value)
      break
    case 'upca':
      encoded = encodeUpcA(value)
      break
    case 'upce':
      encoded = encodeUpcE(value)
      break
    case 'itf':
      encoded = encodeItf(value, options)
      break
    case 'itf14':
      encoded = encodeItf14(value)
      break
    case 'codabar':
      encoded = encodeCodabar(value)
      break
    default:
      return fail(`Unknown barcode type "${String(type)}". Supported: ${BARCODE_TYPES.join(', ')}`)
  }
  return {
    kind: 'barcode',
    type,
    value,
    text: encoded.text,
    modules: encoded.modules,
    labels: encoded.labels ?? [{ text: encoded.text, start: 0, end: encoded.modules.length }],
    guards: encoded.guards ?? [],
  }
}
