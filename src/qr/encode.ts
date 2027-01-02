// Copyright (c) 2026 Xerobi Labs (https://xerobi.com)
// SPDX-License-Identifier: MIT
// Author: Anis Afifi

import { buildMatrix, type ModuleType } from './matrix.ts'
import {
  appendBits,
  MODE_INDICATOR,
  makeBytes,
  makeFnc1,
  numCharCountBits,
  type Segment,
  textSegmenter,
  totalBits,
} from './segments.ts'
import {
  ECC_BY_ORDINAL,
  ECC_ORDINAL,
  getNumDataCodewords,
  MAX_VERSION,
  MIN_VERSION,
  type QrEcc,
} from './tables.ts'

//  -----------------------------------------------------------------------------------------------------

/** Text, or raw bytes (`Uint8Array` or an array of 0-255 integers). */
export type QrInput = string | ArrayLike<number>

/** Options for QR encoding. */
export interface QrOptions {
  /**
   * Error correction level. Higher levels survive more damage but need a denser symbol.
   *
   * - `L` recovers up to ~7% of the symbol
   * - `M` recovers up to ~15%
   * - `Q` recovers up to ~25%
   * - `H` recovers up to ~30%
   *
   * @default 'M'
   */
  ecc?: QrEcc
  /**
   * Raise the error correction level as far as possible without increasing the symbol size.
   * @default false
   */
  boostEcc?: boolean
  /** Smallest version (size) to consider, 1-40. @default 1 */
  minVersion?: number
  /** Largest version (size) to consider, 1-40. @default 40 */
  maxVersion?: number
  /** Force a mask pattern 0-7, or -1 to pick the best one automatically. @default -1 */
  maskPattern?: number
  /**
   * Prefix the data with an ECI header declaring UTF-8. Some scanners need this to decode
   * non-ASCII text correctly; many older ones mishandle it, so it is off by default.
   * @default false
   */
  eci?: boolean
  /**
   * Mark the symbol as GS1 (FNC1 in first position). Pass the raw element string, with ASCII 29
   * (`\x1D`) after each variable-length field that is not last. The data is not validated.
   * @default false
   */
  fnc1?: boolean
}

/** An encoded QR symbol. */
export interface QrResult {
  readonly kind: 'qr'
  /** Symbol version, 1-40. */
  readonly version: number
  /** Width and height in modules (`version * 4 + 17`). Excludes any quiet zone. */
  readonly size: number
  /** Error correction level actually used (may exceed the requested one with `boostEcc`). */
  readonly ecc: QrEcc
  /** Mask pattern used, 0-7. */
  readonly maskPattern: number
  /** `data[y][x]` is `true` for a dark module. */
  readonly data: boolean[][]
  /** `types[y][x]` tells what the module is for; see {@link ModuleType}. */
  readonly types: ModuleType[][]
}

function toBytes(data: ArrayLike<number>): number[] {
  const bytes: number[] = []
  for (let i = 0; i < data.length; i++) {
    const b = data[i] as number
    if (!Number.isInteger(b) || b < 0 || b > 255) {
      throw new RangeError(`Binary data must contain integers 0-255, got ${b} at index ${i}`)
    }
    bytes.push(b)
  }
  return bytes
}

function checkVersion(name: string, value: number): void {
  if (!Number.isInteger(value) || value < MIN_VERSION || value > MAX_VERSION) {
    throw new RangeError(`${name} must be an integer from ${MIN_VERSION} to ${MAX_VERSION}`)
  }
}

/**
 * Encodes text or bytes as a QR Code and returns its module grid (without a quiet zone).
 *
 * @throws {RangeError} if the data does not fit or an option is out of range.
 */
export function encodeQR(data: QrInput, options: QrOptions = {}): QrResult {
  const {
    ecc = 'M',
    boostEcc = false,
    minVersion = MIN_VERSION,
    maxVersion = MAX_VERSION,
    maskPattern = -1,
    eci = false,
    fnc1 = false,
  } = options

  if (!(ecc in ECC_ORDINAL)) throw new RangeError(`ecc must be one of L, M, Q, H (got "${ecc}")`)
  checkVersion('minVersion', minVersion)
  checkVersion('maxVersion', maxVersion)
  if (minVersion > maxVersion) throw new RangeError('minVersion must not exceed maxVersion')
  if (!Number.isInteger(maskPattern) || maskPattern < -1 || maskPattern > 7) {
    throw new RangeError('maskPattern must be an integer from -1 (auto) to 7')
  }

  let segmentsFor: (version: number) => Segment[]
  if (typeof data === 'string' && data === '') {
    // A symbol with no payload is structurally valid but no scanner will read it.
    throw new RangeError('Cannot encode empty data in a QR code')
  }
  if (typeof data === 'string') {
    segmentsFor = textSegmenter(data, eci, fnc1)
  } else if (data && typeof data === 'object' && typeof data.length === 'number') {
    if (data.length === 0) throw new RangeError('Cannot encode empty data in a QR code')
    const bytes = [...(fnc1 ? [makeFnc1()] : []), makeBytes(toBytes(data))]
    segmentsFor = () => bytes
  } else {
    throw new TypeError(`Expected a string or byte array, got ${typeof data}`)
  }

  let eccOrdinal = ECC_ORDINAL[ecc]
  let version = minVersion
  let segments: Segment[]
  let usedBits: number
  for (;;) {
    segments = segmentsFor(version)
    usedBits = totalBits(segments, version)
    if (usedBits <= getNumDataCodewords(version, eccOrdinal) * 8) break
    if (version >= maxVersion) {
      const capacity = getNumDataCodewords(version, eccOrdinal) * 8
      throw new RangeError(
        `Data too long for a QR code: needs ${usedBits} bits, but version ${version} ` +
          `at ECC ${ecc} holds ${capacity}`,
      )
    }
    version++
  }

  if (boostEcc) {
    for (const candidate of [1, 2, 3]) {
      if (usedBits <= getNumDataCodewords(version, candidate) * 8) eccOrdinal = candidate
    }
  }

  const bits: number[] = []
  for (const seg of segments) {
    appendBits(MODE_INDICATOR[seg.mode], 4, bits)
    appendBits(seg.numChars, numCharCountBits(seg.mode, version), bits)
    for (const b of seg.bits) bits.push(b)
  }

  const capacityBits = getNumDataCodewords(version, eccOrdinal) * 8
  appendBits(0, Math.min(4, capacityBits - bits.length), bits) // terminator
  appendBits(0, (8 - (bits.length % 8)) % 8, bits) // byte alignment
  for (let pad = 0xec; bits.length < capacityBits; pad ^= 0xec ^ 0x11) appendBits(pad, 8, bits)

  const codewords = new Array<number>(bits.length / 8).fill(0)
  bits.forEach((b, i) => {
    codewords[i >>> 3] = (codewords[i >>> 3] as number) | (b << (7 - (i & 7)))
  })

  const raw = buildMatrix(version, eccOrdinal, codewords, maskPattern)
  const grid: boolean[][] = []
  const types: ModuleType[][] = []
  for (let y = 0; y < raw.size; y++) {
    const row: boolean[] = []
    const typeRow: ModuleType[] = []
    for (let x = 0; x < raw.size; x++) {
      row.push(raw.modules[y * raw.size + x] === 1)
      typeRow.push(raw.types[y * raw.size + x] as ModuleType)
    }
    grid.push(row)
    types.push(typeRow)
  }

  return {
    kind: 'qr',
    version,
    size: raw.size,
    ecc: ECC_BY_ORDINAL[eccOrdinal] as QrEcc,
    maskPattern: raw.mask,
    data: grid,
    types,
  }
}
