// Copyright (c) 2026 Xerobi Labs (https://xerobi.com)
// SPDX-License-Identifier: MIT
// Author: Anis Afifi

/**
 * Data segments: how text/bytes are packed into bits (numeric, alphanumeric, byte, ECI),
 * including a dynamic-programming segmenter that picks the cheapest mix of modes.
 */

/** Encoding mode of a QR data segment. */
export type SegmentMode = 'numeric' | 'alphanumeric' | 'byte' | 'eci' | 'fnc1'

/** A run of data encoded in a single mode. */
export interface Segment {
  readonly mode: SegmentMode
  /** Characters (numeric/alphanumeric), bytes (byte), or 0 (ECI). */
  readonly numChars: number
  /** Data bits, excluding the mode indicator and character count. */
  readonly bits: readonly number[]
}

const MODE_INDICATOR: Readonly<Record<SegmentMode, number>> = {
  numeric: 0x1,
  alphanumeric: 0x2,
  byte: 0x4,
  eci: 0x7,
  fnc1: 0x5,
}

/** Character-count field widths for versions 1-9, 10-26 and 27-40. */
const COUNT_BITS: Readonly<Record<SegmentMode, readonly [number, number, number]>> = {
  numeric: [10, 12, 14],
  alphanumeric: [9, 11, 13],
  byte: [8, 16, 16],
  eci: [0, 0, 0],
  fnc1: [0, 0, 0],
}

const ALPHANUMERIC_CHARSET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:'
const NUMERIC_REGEX = /^[0-9]*$/
const ALPHANUMERIC_REGEX = /^[A-Z0-9 $%*+\-./:]*$/

const encoder = new TextEncoder()

/** ECI assignment number for UTF-8. */
const ECI_UTF8 = 26

/** Version group (1-9, 10-26, 27-40) that sets the width of length fields. */
export function versionClass(version: number): 0 | 1 | 2 {
  return Math.floor((version + 7) / 17) as 0 | 1 | 2
}

/** Width in bits of the character count field. */
export function numCharCountBits(mode: SegmentMode, version: number): number {
  return COUNT_BITS[mode][versionClass(version)]
}

/** Appends the low `len` bits of `value`, most significant first. */
export function appendBits(value: number, len: number, out: number[]): void {
  if (len < 0 || len > 31 || value >>> len !== 0) throw new RangeError('Value out of range')
  for (let i = len - 1; i >= 0; i--) out.push((value >>> i) & 1)
}

/** Encodes text as UTF-8 bytes. */
export function utf8(text: string): Uint8Array {
  return encoder.encode(text)
}

/** Creates a byte mode segment. */
export function makeBytes(data: ArrayLike<number>): Segment {
  const bits: number[] = []
  for (let i = 0; i < data.length; i++) appendBits(data[i] as number, 8, bits)
  return { mode: 'byte', numChars: data.length, bits }
}

/** Creates a numeric mode segment. */
export function makeNumeric(digits: string): Segment {
  if (!NUMERIC_REGEX.test(digits)) throw new RangeError('String contains non-numeric characters')
  const bits: number[] = []
  for (let i = 0; i < digits.length; ) {
    const n = Math.min(digits.length - i, 3)
    appendBits(Number.parseInt(digits.substring(i, i + n), 10), n * 3 + 1, bits)
    i += n
  }
  return { mode: 'numeric', numChars: digits.length, bits }
}

/** Creates an alphanumeric mode segment. */
export function makeAlphanumeric(text: string): Segment {
  if (!ALPHANUMERIC_REGEX.test(text)) {
    throw new RangeError('String contains unencodable characters in alphanumeric mode')
  }
  const bits: number[] = []
  let i = 0
  for (; i + 2 <= text.length; i += 2) {
    const value =
      ALPHANUMERIC_CHARSET.indexOf(text.charAt(i)) * 45 +
      ALPHANUMERIC_CHARSET.indexOf(text.charAt(i + 1))
    appendBits(value, 11, bits)
  }
  if (i < text.length) appendBits(ALPHANUMERIC_CHARSET.indexOf(text.charAt(i)), 6, bits)
  return { mode: 'alphanumeric', numChars: text.length, bits }
}

/** Extended Channel Interpretation segment declaring the payload as UTF-8. */
export function makeEciUtf8(): Segment {
  const bits: number[] = []
  appendBits(ECI_UTF8, 8, bits) // 0xxxxxxx form (assignment numbers below 128)
  return { mode: 'eci', numChars: 0, bits }
}

/** The GS1 field separator (ASCII 29, "GS"). */
const GS = '\x1d'

/** In FNC1 mode, alphanumeric `%` stands for GS and `%%` for a literal percent sign. */
const escapeFnc1 = (text: string) => text.replace(/%/g, '%%').replaceAll(GS, '%')

/** FNC1 in first position: marks the data as GS1 element strings. */
export function makeFnc1(): Segment {
  return { mode: 'fnc1', numChars: 0, bits: [] }
}

/** Total encoded size in bits, or Infinity if a segment overflows its count field. */
export function totalBits(segments: readonly Segment[], version: number): number {
  let result = 0
  for (const seg of segments) {
    const countBits = numCharCountBits(seg.mode, version)
    if (seg.numChars >= 1 << countBits) return Number.POSITIVE_INFINITY
    result += 4 + countBits + seg.bits.length
  }
  return result
}

/** Encodes a whole string in the single most compact mode. */
export function simpleSegments(text: string, fnc1 = false): Segment[] {
  if (text === '') return []
  if (NUMERIC_REGEX.test(text)) return [makeNumeric(text)]
  const alphanumeric = fnc1 ? escapeFnc1(text) : text
  if (ALPHANUMERIC_REGEX.test(alphanumeric)) return [makeAlphanumeric(alphanumeric)]
  return [makeBytes(utf8(text))]
}

const MODES = ['byte', 'alphanumeric', 'numeric'] as const

function utf8Length(codePoint: number): number {
  if (codePoint < 0x80) return 1
  if (codePoint < 0x800) return 2
  if (codePoint < 0x10000) return 3 // lone surrogates are replaced by U+FFFD (3 bytes)
  return 4
}

/**
 * Splits `text` into segments minimising the encoded size at the given version.
 * Costs are tracked in 1/6 bit units (numeric = 3.33 bits/char, alphanumeric = 5.5 bits/char).
 */
export function optimalSegments(text: string, version: number, fnc1 = false): Segment[] {
  const chars = Array.from(text)
  const n = chars.length
  if (n === 0) return []

  const head = MODES.map((mode) => (4 + numCharCountBits(mode, version)) * 6)
  const cost = new Array<number>(n * 3).fill(Number.POSITIVE_INFINITY)
  const from = new Array<number>(n * 3).fill(-1)

  for (let i = 0; i < n; i++) {
    const ch = chars[i] as string
    const step = [
      utf8Length(ch.codePointAt(0) as number) * 8 * 6,
      fnc1 && ch === '%'
        ? 66 // escaped as %%
        : ALPHANUMERIC_CHARSET.includes(ch) || (fnc1 && ch === GS)
          ? 33
          : Number.POSITIVE_INFINITY,
      ch >= '0' && ch <= '9' ? 20 : Number.POSITIVE_INFINITY,
    ] as const

    for (let m = 0; m < 3; m++) {
      const stepCost = step[m] as number
      if (stepCost === Number.POSITIVE_INFINITY) continue
      if (i === 0) {
        cost[m] = (head[m] as number) + stepCost
        continue
      }
      let best = Number.POSITIVE_INFINITY
      let bestFrom = -1
      for (let k = 0; k < 3; k++) {
        const p = (m + k) % 3 // try continuing the same mode first
        const prev = cost[(i - 1) * 3 + p] as number
        if (prev === Number.POSITIVE_INFINITY) continue
        const c = p === m ? prev : Math.ceil(prev / 6) * 6 + (head[m] as number)
        if (c < best) {
          best = c
          bestFrom = p
        }
      }
      cost[i * 3 + m] = best + stepCost
      from[i * 3 + m] = bestFrom
    }
  }

  let mode = 0
  for (let m = 1; m < 3; m++) {
    if ((cost[(n - 1) * 3 + m] as number) < (cost[(n - 1) * 3 + mode] as number)) mode = m
  }
  const modeAt = new Array<number>(n)
  for (let i = n - 1; i >= 0; i--) {
    modeAt[i] = mode
    mode = from[i * 3 + mode] as number
  }

  const segments: Segment[] = []
  for (let start = 0; start < n; ) {
    let end = start
    while (end < n && modeAt[end] === modeAt[start]) end++
    const slice = chars.slice(start, end).join('')
    const kind = MODES[modeAt[start] as number]
    segments.push(
      kind === 'numeric'
        ? makeNumeric(slice)
        : kind === 'alphanumeric'
          ? makeAlphanumeric(fnc1 ? escapeFnc1(slice) : slice)
          : makeBytes(utf8(slice)),
    )
    start = end
  }
  return segments
}

/**
 * Returns a function mapping a version to the cheapest segmentation of `text`.
 * Results are cached per character-count class (versions 1-9, 10-26, 27-40).
 */
export function textSegmenter(
  text: string,
  eci: boolean,
  fnc1 = false,
): (version: number) => Segment[] {
  const simple = simpleSegments(text, fnc1)
  // Header order required by ISO/IEC 18004: ECI, then FNC1, then data.
  const header = [...(eci ? [makeEciUtf8()] : []), ...(fnc1 ? [makeFnc1()] : [])]
  const cache: (Segment[] | undefined)[] = []
  return (version) => {
    const cls = versionClass(version)
    let optimal = cache[cls]
    if (!optimal) {
      optimal = optimalSegments(text, version, fnc1)
      cache[cls] = optimal
    }
    const chosen = totalBits(optimal, version) <= totalBits(simple, version) ? optimal : simple
    return [...header, ...chosen]
  }
}

export { MODE_INDICATOR }
