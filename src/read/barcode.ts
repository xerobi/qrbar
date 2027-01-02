// Copyright (c) 2026 Xerobi Labs (https://xerobi.com)
// SPDX-License-Identifier: MIT
// Author: Anis Afifi

import { CODABAR_CHARSET, CODABAR_PATTERNS } from '../barcode/codabar.ts'
import { CODE39_PATTERNS } from '../barcode/code39.ts'
import { CODE93_CHARSET, CODE93_PATTERNS, CODE93_START_STOP } from '../barcode/code93.ts'
import { CODE128_PATTERNS } from '../barcode/code128.ts'
import { gs1CheckDigit } from '../barcode/common.ts'
import { EAN_G, EAN_L, EAN_R, EAN13_PARITY, UPCE_PARITY, upceToUpcaBody } from '../barcode/ean.ts'
import { BARCODE_TYPES, type BarcodeType } from '../barcode/index.ts'
import { ITF_PATTERNS } from '../barcode/itf.ts'
import { type BitMatrix, binarize, type ImageLike, toLuminance, upscale } from './image.ts'

//  -----------------------------------------------------------------------------------------------------

/** A barcode read from an image. */
export interface BarcodeScan {
  /** Always `barcode`. */
  readonly kind: 'barcode'
  /** Symbology detected. */
  readonly type: BarcodeType
  /** Decoded data. Start/stop characters and check characters are not included, except for
   *  EAN, UPC and ITF-14, whose check digit is part of the number. */
  readonly text: string
  /** AIM symbology identifier, e.g. `]C1` for GS1-128 or `]E0` for EAN-13. */
  readonly symbology: string
}

/** Options for `decodeBarcode`. */
export interface ReadBarcodeOptions {
  /**
   * Retry on enlarged copies of the image when nothing is found, which helps with bars only a
   * pixel or two wide. Turn it off for video frames.
   * @default true
   */
  upscale?: boolean
  /** Restrict reading to these symbologies. Default: all. */
  types?: readonly BarcodeType[]
  /** `'auto'` (default) also tries light bars on a dark background. */
  invert?: 'auto' | 'never' | 'only'
}

/**
 * A scan line as alternating run widths in pixels. `runs[0]` is the (possibly zero-width)
 * light run before the first bar, so bars sit at odd indexes.
 */
type Runs = number[]

type Hit = { type: BarcodeType; text: string; end: number; symbology?: string }
type Decoder = (runs: Runs, start: number) => Hit | null

// --- Pattern matching -------------------------------------------------------------------

const MAX_ELEMENT_ERROR = 0.8

/** Best match of `count` runs (normalised to `modules` modules) among `patterns`. */
function bestMatch(
  runs: Runs,
  start: number,
  patterns: readonly (readonly number[])[],
  modules: number,
  maxError = MAX_ELEMENT_ERROR,
): number {
  const count = (patterns[0] as readonly number[]).length
  if (start + count > runs.length) return -1
  let total = 0
  for (let k = 0; k < count; k++) total += runs[start + k] as number
  if (total <= 0) return -1
  const unit = total / modules
  let best = -1
  let bestError = Number.POSITIVE_INFINITY
  for (let p = 0; p < patterns.length; p++) {
    const pattern = patterns[p] as readonly number[]
    let error = 0
    let worst = 0
    for (let k = 0; k < count; k++) {
      const d = Math.abs((runs[start + k] as number) / unit - (pattern[k] as number))
      error += d * d
      if (d > worst) worst = d
    }
    if (worst <= maxError && error < bestError) {
      bestError = error
      best = p
    }
  }
  return best
}

const widthsOf = (pattern: string) => Array.from(pattern, Number)

/** Run lengths of a module string such as `0001101`. */
function runLengths(bits: string): number[] {
  const out: number[] = []
  let count = 0
  for (let i = 0; i < bits.length; i++) {
    count++
    if (bits[i + 1] !== bits[i]) {
      out.push(count)
      count = 0
    }
  }
  return out
}

/** AIM identifiers. Code 128 overrides its entry when FNC1 says so. */
const SYMBOLOGY: Record<BarcodeType, string> = {
  code128: ']C0',
  code39: ']A0',
  code93: ']G0',
  ean13: ']E0',
  ean8: ']E4',
  upca: ']E0',
  upce: ']E0',
  itf: ']I0',
  itf14: ']I1',
  codabar: ']F0',
}

// --- Code 128 ---------------------------------------------------------------------------

const C128 = CODE128_PATTERNS.map(widthsOf)
const C128_DATA = C128.slice(0, 106)
const C128_STOP = C128[106] as number[]

function decodeCode128(runs: Runs, start: number): ReturnType<Decoder> {
  const first = bestMatch(runs, start, C128_DATA.slice(103, 106), 11)
  if (first < 0) return null
  const startCode = 103 + first
  const codes: number[] = [startCode]
  let at = start + 6
  for (;;) {
    if (at + 7 <= runs.length && bestMatch(runs, at, [C128_STOP], 13) === 0 && codes.length >= 3)
      break
    const v = bestMatch(runs, at, C128_DATA, 11)
    if (v < 0 || v >= 103 || codes.length > 200) return null
    codes.push(v)
    at += 6
  }
  const checksum = codes.pop() as number
  let sum = startCode
  for (let i = 1; i < codes.length; i++) sum += (codes[i] as number) * i
  if (sum % 103 !== checksum) return null

  let set: 'A' | 'B' | 'C' = startCode === 103 ? 'A' : startCode === 104 ? 'B' : 'C'
  let shifted = false
  let text = ''
  let symbology: string | undefined
  for (let i = 1; i < codes.length; i++) {
    const c = codes[i] as number
    const active: 'A' | 'B' | 'C' = shifted ? (set === 'A' ? 'B' : 'A') : set
    shifted = false
    if (c === 102) {
      // FNC1: first position marks GS1-128, second an application indicator, later it is GS
      if (i === 1) symbology = ']C1'
      else if (i === 2 && /^([A-Za-z]|\d\d)$/.test(text)) symbology = ']C2'
      else text += '\x1d'
      continue
    }
    if (active === 'C') {
      if (c < 100) text += String(c).padStart(2, '0')
      else if (c === 100) set = 'B'
      else if (c === 101) set = 'A'
      else return null
      continue
    }
    if (c < 96) {
      text += String.fromCharCode(active === 'A' && c >= 64 ? c - 64 : c + 32)
    } else if (c === 98) shifted = true
    else if (c === 99) set = 'C'
    else if (c === 100 && active === 'A') set = 'B'
    else if (c === 101 && active === 'B') set = 'A'
    else if (c === 96 || c === 97) {
      // FNC2 and FNC3 carry no characters
    } else return null // FNC4 (extended ASCII) is not supported
  }
  return text ? { type: 'code128', text, end: at + 7, symbology } : null
}

// --- Narrow/wide symbologies ------------------------------------------------------------

/** Classifies each run as narrow (0) or wide (1) using the largest gap between sizes. */
function narrowWide(widths: number[]): number[] | null {
  const sorted = widths.slice().sort((a, b) => a - b)
  let gap = 0
  let split = 0
  for (let i = 1; i < sorted.length; i++) {
    const g = (sorted[i] as number) / Math.max(1e-9, sorted[i - 1] as number)
    if (g > gap) {
      gap = g
      split = i
    }
  }
  if (gap < 1.35) return null // no clear narrow/wide distinction
  const threshold = ((sorted[split] as number) + (sorted[split - 1] as number)) / 2
  return widths.map((w) => (w > threshold ? 1 : 0))
}

const CODE39_BY_PATTERN = new Map<string, string>()
for (const [ch, p] of Object.entries(CODE39_PATTERNS)) {
  CODE39_BY_PATTERN.set(Array.from(p, (c) => (c === 'w' ? '1' : '0')).join(''), ch)
}

function decodeCode39(runs: Runs, start: number): ReturnType<Decoder> {
  let at = start
  let text = ''
  let started = false
  for (let guard = 0; guard < 100; guard++) {
    if (at + 9 > runs.length) return null
    const bits = narrowWide(runs.slice(at, at + 9))
    if (bits?.reduce((a, b) => a + b, 0) !== 3) return null
    const ch = CODE39_BY_PATTERN.get(bits.join(''))
    if (!ch) return null
    if (!started) {
      if (ch !== '*') return null
      started = true
    } else if (ch === '*') {
      return text ? { type: 'code39', text, end: at + 9 } : null
    } else text += ch
    at += 10 // 9 elements + the inter-character gap
  }
  return null
}

const CODABAR_BY_PATTERN = new Map<string, string>()
CODABAR_PATTERNS.forEach((bits, i) => {
  CODABAR_BY_PATTERN.set(bits.toString(2).padStart(7, '0'), CODABAR_CHARSET[i] as string)
})

function decodeCodabar(runs: Runs, start: number): ReturnType<Decoder> {
  let at = start
  let text = ''
  for (let guard = 0; guard < 100; guard++) {
    if (at + 7 > runs.length) return null
    const bits = narrowWide(runs.slice(at, at + 7))
    if (!bits) return null
    const ch = CODABAR_BY_PATTERN.get(bits.join(''))
    if (!ch) return null
    if (text === '' && !/[A-D]/.test(ch)) return null
    text += ch
    if (text.length > 1 && /[A-D]/.test(ch)) {
      return text.length >= 3 ? { type: 'codabar', text, end: at + 7 } : null
    }
    at += 8
  }
  return null
}

const ITF_BY_PATTERN = new Map<string, number>()
ITF_PATTERNS.forEach((p, i) => {
  ITF_BY_PATTERN.set(Array.from(p, (c) => (c === 'w' ? '1' : '0')).join(''), i)
})

function decodeItf(runs: Runs, start: number): ReturnType<Decoder> {
  if (start + 4 > runs.length) return null
  const narrow =
    ((runs[start] as number) +
      (runs[start + 1] as number) +
      (runs[start + 2] as number) +
      (runs[start + 3] as number)) /
    4
  for (let k = 0; k < 4; k++)
    if (Math.abs((runs[start + k] as number) - narrow) > narrow * 0.6) return null
  const isWide = (w: number) => w > narrow * 1.75
  let at = start + 4
  let digits = ''
  while (at + 10 <= runs.length) {
    const bars: string[] = []
    const spaces: string[] = []
    for (let k = 0; k < 5; k++) {
      bars.push(isWide(runs[at + k * 2] as number) ? '1' : '0')
      spaces.push(isWide(runs[at + k * 2 + 1] as number) ? '1' : '0')
    }
    const a = ITF_BY_PATTERN.get(bars.join(''))
    const b = ITF_BY_PATTERN.get(spaces.join(''))
    if (a === undefined || b === undefined) break
    digits += `${a}${b}`
    at += 10
  }
  // stop pattern: wide bar, narrow space, narrow bar
  if (
    digits.length >= 4 &&
    at + 3 <= runs.length &&
    isWide(runs[at] as number) &&
    !isWide(runs[at + 1] as number) &&
    !isWide(runs[at + 2] as number)
  ) {
    const itf14 = digits.length === 14 && gs1CheckDigit(digits.slice(0, 13)) === Number(digits[13])
    return { type: itf14 ? 'itf14' : 'itf', text: digits, end: at + 3 }
  }
  return null
}

// --- Code 93 ----------------------------------------------------------------------------

const C93_BY_BITS = new Map<string, number>()
CODE93_PATTERNS.forEach((p, i) => {
  C93_BY_BITS.set(p.toString(2).padStart(9, '0'), i)
})

function code93Index(runs: Runs, at: number): number {
  if (at + 6 > runs.length) return -1
  let total = 0
  for (let k = 0; k < 6; k++) total += runs[at + k] as number
  const unit = total / 9
  let bits = ''
  for (let k = 0; k < 6; k++) {
    const w = (runs[at + k] as number) / unit
    const n = Math.round(w)
    if (n < 1 || n > 4 || Math.abs(w - n) > 0.5) return -1
    bits += (k % 2 === 0 ? '1' : '0').repeat(n)
  }
  return bits.length === 9 ? (C93_BY_BITS.get(bits) ?? -1) : -1
}

function decodeCode93(runs: Runs, start: number): ReturnType<Decoder> {
  if (code93Index(runs, start) !== CODE93_START_STOP) return null
  const indices: number[] = []
  let at = start + 6
  for (let guard = 0; guard < 120; guard++) {
    const idx = code93Index(runs, at)
    if (idx < 0) return null
    if (idx === CODE93_START_STOP) break
    if (idx > 42) return null // full-ASCII shift characters are not supported
    indices.push(idx)
    at += 6
  }
  if (indices.length < 3) return null
  const weigh = (values: number[], max: number) =>
    values.reduce((sum, v, i) => sum + v * (((values.length - 1 - i) % max) + 1), 0) % 47
  const k = indices.pop() as number
  const c = indices.pop() as number
  if (weigh(indices, 20) !== c || weigh([...indices, c], 15) !== k) return null
  return { type: 'code93', text: indices.map((i) => CODE93_CHARSET[i]).join(''), end: at + 7 }
}

// --- EAN / UPC --------------------------------------------------------------------------

const EAN_DIGITS = {
  L: EAN_L.map(runLengths),
  G: EAN_G.map(runLengths),
  R: EAN_R.map(runLengths),
}
const LG = [...EAN_DIGITS.L, ...EAN_DIGITS.G]
const EAN_MAX_ERROR = 0.6

function nearlyEqual(runs: Runs, at: number, count: number, unit: number): boolean {
  for (let k = 0; k < count; k++) {
    if (Math.abs((runs[at + k] as number) - unit) > unit * 0.7 + 0.5) return false
  }
  return true
}

function decodeEan(runs: Runs, start: number): ReturnType<Decoder> {
  if (
    start + 3 > runs.length ||
    !nearlyEqual(
      runs,
      start,
      3,
      ((runs[start] as number) + (runs[start + 1] as number) + (runs[start + 2] as number)) / 3,
    )
  ) {
    return null
  }
  const guardUnit =
    ((runs[start] as number) + (runs[start + 1] as number) + (runs[start + 2] as number)) / 3

  // every digit must have the module size of the start guard (rejects look-alike noise)
  const sameScale = (at: number) => {
    if (at + 4 > runs.length) return false
    const unit =
      ((runs[at] as number) +
        (runs[at + 1] as number) +
        (runs[at + 2] as number) +
        (runs[at + 3] as number)) /
      7
    return Math.abs(unit - guardUnit) <= guardUnit * 0.45
  }
  const left = (count: number, from: number) => {
    const digits: number[] = []
    const parity: string[] = []
    let at = from
    for (let i = 0; i < count; i++) {
      if (!sameScale(at)) return null
      const m = bestMatch(runs, at, LG, 7, EAN_MAX_ERROR)
      if (m < 0) return null
      digits.push(m % 10)
      parity.push(m < 10 ? 'L' : 'G')
      at += 4
    }
    return { digits, parity: parity.join(''), end: at }
  }
  const right = (count: number, from: number) => {
    const digits: number[] = []
    let at = from
    for (let i = 0; i < count; i++) {
      if (!sameScale(at)) return null
      const m = bestMatch(runs, at, EAN_DIGITS.R, 7, EAN_MAX_ERROR)
      if (m < 0) return null
      digits.push(m)
      at += 4
    }
    return { digits, end: at }
  }
  const atEnd = (at: number) => at + 3 <= runs.length && nearlyEqual(runs, at, 3, guardUnit)
  const center = (at: number) => at + 5 <= runs.length && nearlyEqual(runs, at, 5, guardUnit)

  // EAN-13 / UPC-A
  const l6 = left(6, start + 3)
  if (l6 && center(l6.end)) {
    const r6 = right(6, l6.end + 5)
    if (r6 && atEnd(r6.end)) {
      const first = EAN13_PARITY.indexOf(l6.parity)
      if (first >= 0) {
        const all = [first, ...l6.digits, ...r6.digits].join('')
        if (gs1CheckDigit(all.slice(0, 12)) === Number(all[12])) {
          const end = r6.end + 3
          return first === 0
            ? { type: 'upca', text: all.slice(1), end }
            : { type: 'ean13', text: all, end }
        }
      }
    }
  }
  // UPC-E: six digits and a six-element end guard. The parity of the digits encodes the check
  // digit (and the number system: system 1 uses the inverted pattern).
  if (l6 && l6.end + 6 <= runs.length && nearlyEqual(runs, l6.end, 6, guardUnit)) {
    const toLG = (p: string) => p.replace(/O/g, 'L').replace(/E/g, 'G')
    const invertLG = (p: string) => p.replace(/./g, (c) => (c === 'L' ? 'G' : 'L'))
    const six = l6.digits.join('')
    for (let check = 0; check < 10; check++) {
      const system0 = toLG(UPCE_PARITY[check] as string)
      const system = l6.parity === system0 ? 0 : l6.parity === invertLG(system0) ? 1 : -1
      if (system >= 0 && gs1CheckDigit(upceToUpcaBody(String(system), six)) === check) {
        return { type: 'upce', text: `${system}${six}${check}`, end: l6.end + 6 }
      }
    }
  }
  // EAN-8
  const l4 = left(4, start + 3)
  if (l4 && center(l4.end) && !l4.parity.includes('G')) {
    const r4 = right(4, l4.end + 5)
    if (r4 && atEnd(r4.end)) {
      const all = [...l4.digits, ...r4.digits].join('')
      if (gs1CheckDigit(all.slice(0, 7)) === Number(all[7]))
        return { type: 'ean8', text: all, end: r4.end + 3 }
    }
  }
  return null
}

// --- Scanning ---------------------------------------------------------------------------

const DECODERS: Array<{ types: BarcodeType[]; run: Decoder }> = [
  { types: ['ean13', 'upca', 'upce', 'ean8'], run: decodeEan },
  { types: ['code128'], run: decodeCode128 },
  { types: ['code93'], run: decodeCode93 },
  { types: ['itf', 'itf14'], run: decodeItf },
  { types: ['code39'], run: decodeCode39 },
  { types: ['codabar'], run: decodeCodabar },
]

function lineRuns(get: (i: number) => boolean, length: number): Runs {
  const runs: number[] = []
  let color = get(0)
  if (color) runs.push(0)
  let start = 0
  for (let i = 1; i <= length; i++) {
    const c = i < length ? get(i) : !color
    if (c !== color) {
      runs.push(i - start)
      start = i
      color = c
    }
  }
  return runs
}

/** Standards require a quiet zone of at least 7-10 modules on both sides of a symbol. */
function hasQuietZones(runs: Runs, start: number, end: number): boolean {
  let bars = 0
  let sum = 0
  for (let k = start; k < end; k += 2) {
    sum += runs[k] as number
    bars++
  }
  const minimum = (sum / Math.max(1, bars)) * 3.5
  const before = start > 1 ? (runs[start - 1] as number) : Number.POSITIVE_INFINITY
  const after = end < runs.length ? (runs[end] as number) : Number.POSITIVE_INFINITY
  return before >= minimum && after >= minimum
}

type Found = { type: BarcodeType; text: string; symbology: string; count: number }

function decodeLine(
  runs: Runs,
  allowed: ReadonlySet<BarcodeType>,
  found: Map<string, Found>,
): void {
  for (let i = 1; i < runs.length - 3; i += 2) {
    for (const { types, run } of DECODERS) {
      if (!types.some((t) => allowed.has(t))) continue
      const hit = run(runs, i)
      if (hit && allowed.has(hit.type) && hasQuietZones(runs, i, hit.end)) {
        const symbology = hit.symbology ?? SYMBOLOGY[hit.type]
        const key = `${symbology}:${hit.type}:${hit.text}`
        const entry = found.get(key)
        if (entry) entry.count++
        else found.set(key, { type: hit.type, text: hit.text, symbology, count: 1 })
        return
      }
    }
  }
}

function scan(bm: BitMatrix, allowed: ReadonlySet<BarcodeType>): BarcodeScan | null {
  const found = new Map<string, Found>()
  const { width, height } = bm
  let lines = 0
  const horizontalStep = Math.max(1, Math.floor(height / 60))
  const verticalStep = Math.max(1, Math.floor(width / 60))

  const handle = (runs: Runs) => {
    if (runs.length < 8) return
    lines++
    decodeLine(runs, allowed, found)
    // Reading right-to-left finds upside-down codes. Keep the "light run first" layout.
    const reversed = runs.slice().reverse()
    if ((runs.length - 1) % 2 === 1) reversed.unshift(0)
    decodeLine(reversed, allowed, found)
  }
  for (let y = Math.floor(horizontalStep / 2); y < height; y += horizontalStep)
    handle(lineRuns((x) => bm.get(x, y), width))
  for (let x = Math.floor(verticalStep / 2); x < width; x += verticalStep)
    handle(lineRuns((y) => bm.get(x, y), height))

  let best: Found | null = null
  for (const entry of found.values()) {
    const needed = lines <= 3 ? 1 : 2 // a real symbol is tall, so several lines agree
    if (entry.count >= needed && (!best || entry.count > best.count)) best = entry
  }
  return best
    ? { kind: 'barcode', type: best.type, text: best.text, symbology: best.symbology }
    : null
}

/**
 * Reads a linear barcode from an image. Barcodes must be roughly axis-aligned (upright,
 * upside down, or turned 90 degrees); small tilts are tolerated.
 *
 * @returns the decoded barcode, or `null` if none could be read.
 */
export function decodeBarcode(
  image: ImageLike,
  options: ReadBarcodeOptions = {},
): BarcodeScan | null {
  const allowed = new Set<BarcodeType>(options.types ?? BARCODE_TYPES)
  const mode = options.invert ?? 'auto'
  const lum = toLuminance(image)

  const attempt = (pixels: Uint8Array, width: number, height: number): BarcodeScan | null => {
    const dark = binarize(pixels, width, height)
    if (mode !== 'only') {
      const hit = scan(dark, allowed)
      if (hit) return hit
    }
    return mode === 'never' ? null : scan(dark.inverted(), allowed)
  }

  const direct = attempt(lum, image.width, image.height)
  if (direct) return direct
  // Bars only a pixel or two wide read better when enlarged.
  for (const factor of options.upscale === false ? [] : [2, 3]) {
    if (image.width * image.height * factor * factor > 4_000_000) break
    const hit = attempt(
      upscale(lum, image.width, image.height, factor),
      image.width * factor,
      image.height * factor,
    )
    if (hit) return hit
  }
  return null
}
