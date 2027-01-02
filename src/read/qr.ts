// Copyright (c) 2026 Xerobi Labs (https://xerobi.com)
// SPDX-License-Identifier: MIT
// Author: Anis Afifi

import { buildMatrix, ModuleType, maskInverts } from '../qr/matrix.ts'
import { numCharCountBits, type SegmentMode } from '../qr/segments.ts'
import {
  ECC_BY_ORDINAL,
  ECC_CODEWORDS_PER_BLOCK,
  getNumDataCodewords,
  getNumRawDataModules,
  NUM_ERROR_CORRECTION_BLOCKS,
  type QrEcc,
} from '../qr/tables.ts'
import { findFinders, findTriples } from './finder.ts'
import { finderCorners, homography, type Transform } from './geometry.ts'
import {
  type BitMatrix,
  binarize,
  type ImageLike,
  type Point,
  toLuminance,
  upscale,
} from './image.ts'
import { correctBlock } from './rs-decode.ts'

//  -----------------------------------------------------------------------------------------------------

/** A QR code read from an image. */
export interface QrScan {
  /** Always `qr`. */
  readonly kind: 'qr'
  /** Decoded text. Bytes that are not valid UTF-8 are read as ISO-8859-1, as the standard says. */
  readonly text: string
  /**
   * AIM symbology identifier: `]Q1` plain, `]Q3` GS1 (FNC1 first position), `]Q5` FNC1 second
   * position; `]Q2`, `]Q4`, `]Q6` are the same with an ECI header.
   */
  readonly symbology: string
  /** The raw payload bytes. */
  readonly bytes: Uint8Array
  /** Symbol version, 1-40. */
  readonly version: number
  /** Error correction level of the symbol. */
  readonly ecc: QrEcc
  /** Mask pattern, 0-7. */
  readonly maskPattern: number
  /** Symbol corners in image pixels: top-left, top-right, bottom-right, bottom-left. */
  readonly corners: [Point, Point, Point, Point]
  /** Codewords repaired by error correction (0 for a clean symbol). */
  readonly correctedErrors: number
}

// --- Format and version information (BCH codes) ------------------------------------------

function bchRemainder(value: number, generator: number, degree: number): number {
  let rem = value
  for (let i = 0; i < degree; i++) rem = (rem << 1) ^ ((rem >>> (degree - 1)) * generator)
  return rem & ((1 << degree) - 1)
}

const FORMAT_CODES: Array<{ code: number; ecc: number; mask: number }> = []
for (let data = 0; data < 32; data++) {
  FORMAT_CODES.push({
    code: ((data << 10) | bchRemainder(data, 0x537, 10)) ^ 0x5412,
    ecc: data >>> 3,
    mask: data & 7,
  })
}
const ECC_FROM_FORMAT = [1, 0, 3, 2] // format bits -> ordinal (L, M, Q, H)

const VERSION_CODES: Array<{ code: number; version: number }> = []
for (let v = 7; v <= 40; v++)
  VERSION_CODES.push({ code: (v << 12) | bchRemainder(v, 0x1f25, 12), version: v })

const popcount = (n: number) => {
  let c = 0
  for (let x = n; x; x &= x - 1) c++
  return c
}

function closest<T extends { code: number }>(
  table: T[],
  bits: number,
  maxDistance: number,
): T | null {
  let best: T | null = null
  let bestDistance = maxDistance + 1
  for (const entry of table) {
    const d = popcount(entry.code ^ bits)
    if (d < bestDistance) {
      best = entry
      bestDistance = d
    }
  }
  return best
}

// --- Geometry ---------------------------------------------------------------------------

/** Samples the module grid through a transform, voting over five points per module. */
function sample(bm: BitMatrix, transform: Transform, dim: number): Uint8Array {
  const grid = new Uint8Array(dim * dim)
  const offsets = [
    [0, 0],
    [-0.25, 0],
    [0.25, 0],
    [0, -0.25],
    [0, 0.25],
  ] as const
  for (let y = 0; y < dim; y++) {
    for (let x = 0; x < dim; x++) {
      let dark = 0
      for (const [ox, oy] of offsets) {
        const p = transform(x + 0.5 + ox, y + 0.5 + oy)
        if (bm.get(Math.floor(p.x), Math.floor(p.y))) dark++
      }
      grid[y * dim + x] = dark >= 3 ? 1 : 0
    }
  }
  return grid
}

/** Looks for the bottom-right alignment pattern near where the transform predicts it. */
function findAlignment(
  bm: BitMatrix,
  transform: Transform,
  dim: number,
  moduleSize: number,
): Point | null {
  const c = dim - 6.5
  const predicted = transform(c, c)
  const ux = transform(c + 1, c)
  const uy = transform(c, c + 1)
  const ax = { x: ux.x - predicted.x, y: ux.y - predicted.y }
  const ay = { x: uy.x - predicted.x, y: uy.y - predicted.y }

  const score = (px: number, py: number): number => {
    let s = 0
    for (let j = -2; j <= 2; j++) {
      for (let i = -2; i <= 2; i++) {
        const dark = Math.max(Math.abs(i), Math.abs(j)) !== 1
        const x = px + i * ax.x + j * ay.x
        const y = py + i * ax.y + j * ay.y
        if (bm.get(Math.floor(x), Math.floor(y)) === dark) s++
      }
    }
    return s
  }

  let best: Point | null = null
  let bestScore = -1
  const search = (cx: number, cy: number, radius: number, step: number) => {
    for (let dy = -radius; dy <= radius; dy += step) {
      for (let dx = -radius; dx <= radius; dx += step) {
        const s = score(cx + dx, cy + dy)
        const penalty = Math.hypot(dx, dy) * 1e-6
        if (s - penalty > bestScore) {
          bestScore = s - penalty
          best = { x: cx + dx, y: cy + dy }
        }
      }
    }
  }
  search(predicted.x, predicted.y, moduleSize * 3, moduleSize / 3)
  if (best) search((best as Point).x, (best as Point).y, moduleSize / 3, moduleSize / 8)
  return best && bestScore >= 21 ? best : null
}

// --- Bitstream --------------------------------------------------------------------------

class BitReader {
  private pos = 0
  constructor(private readonly bytes: Uint8Array) {}
  get remaining(): number {
    return this.bytes.length * 8 - this.pos
  }
  read(n: number): number {
    let v = 0
    for (let i = 0; i < n; i++) {
      v = (v << 1) | (((this.bytes[this.pos >> 3] as number) >> (7 - (this.pos & 7))) & 1)
      this.pos++
    }
    return v >>> 0
  }
}

const ALPHANUMERIC = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:'
const ECI_LABELS: Record<number, string> = {
  1: 'iso-8859-1',
  3: 'iso-8859-1',
  4: 'iso-8859-2',
  5: 'iso-8859-3',
  6: 'iso-8859-4',
  7: 'iso-8859-5',
  8: 'iso-8859-6',
  9: 'iso-8859-7',
  10: 'iso-8859-8',
  11: 'iso-8859-9',
  13: 'iso-8859-11',
  15: 'iso-8859-13',
  17: 'iso-8859-15',
  20: 'shift_jis',
  21: 'windows-1250',
  22: 'windows-1251',
  23: 'windows-1252',
  24: 'windows-1256',
  25: 'utf-16be',
  26: 'utf-8',
  27: 'us-ascii',
  28: 'big5',
  29: 'gb18030',
  30: 'euc-kr',
}

function decodeBytes(bytes: Uint8Array, label: string | null): string {
  if (label) {
    try {
      return new TextDecoder(label).decode(bytes)
    } catch {
      // unsupported label: fall through to the heuristic
    }
  }
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    return new TextDecoder('iso-8859-1').decode(bytes)
  }
}

function parseData(
  data: Uint8Array,
  version: number,
): { text: string; bytes: Uint8Array; symbology: string } | null {
  const reader = new BitReader(data)
  const pieces: string[] = []
  const raw: number[] = []
  let eci: string | null = null
  let hasEci = false
  let fnc1: 0 | 1 | 2 = 0
  const modeName: Record<number, SegmentMode> = { 1: 'numeric', 2: 'alphanumeric', 4: 'byte' }

  while (reader.remaining >= 4) {
    const mode = reader.read(4)
    if (mode === 0) break
    if (mode === 7) {
      let designator = reader.read(8)
      if ((designator & 0x80) === 0) {
        // one byte
      } else if ((designator & 0xc0) === 0x80)
        designator = ((designator & 0x3f) << 8) | reader.read(8)
      else designator = ((designator & 0x1f) << 16) | reader.read(16)
      eci = ECI_LABELS[designator] ?? null
      hasEci = true
      continue
    }
    if (mode === 3) {
      reader.read(16) // structured append header
      continue
    }
    if (mode === 5) {
      fnc1 = 1
      continue
    }
    if (mode === 9) {
      reader.read(8) // application indicator, not part of the text
      fnc1 = 2
      continue
    }
    if (mode === 8) {
      const count = reader.read(version < 10 ? 8 : version < 27 ? 10 : 12)
      if (reader.remaining < count * 13) return null
      const sjis: number[] = []
      for (let i = 0; i < count; i++) {
        const v = reader.read(13)
        let code = (((v / 0xc0) | 0) << 8) | (v % 0xc0)
        code += code < 0x1f00 ? 0x8140 : 0xc140
        sjis.push(code >> 8, code & 0xff)
      }
      const bytes = Uint8Array.from(sjis)
      raw.push(...bytes)
      pieces.push(decodeBytes(bytes, 'shift_jis'))
      continue
    }
    const name = modeName[mode]
    if (!name) return null
    const count = reader.read(numCharCountBits(name, version))
    if (name === 'numeric') {
      let text = ''
      let left = count
      while (left >= 3) {
        if (reader.remaining < 10) return null
        const v = reader.read(10)
        if (v >= 1000) return null
        text += String(v).padStart(3, '0')
        left -= 3
      }
      if (left === 2) {
        if (reader.remaining < 7) return null
        const v = reader.read(7)
        if (v >= 100) return null
        text += String(v).padStart(2, '0')
      } else if (left === 1) {
        if (reader.remaining < 4) return null
        const v = reader.read(4)
        if (v >= 10) return null
        text += String(v)
      }
      pieces.push(text)
      for (const ch of text) raw.push(ch.charCodeAt(0))
    } else if (name === 'alphanumeric') {
      let text = ''
      let left = count
      while (left >= 2) {
        if (reader.remaining < 11) return null
        const v = reader.read(11)
        if (v >= 45 * 45) return null
        text += ALPHANUMERIC[(v / 45) | 0] as string
        text += ALPHANUMERIC[v % 45] as string
        left -= 2
      }
      if (left === 1) {
        if (reader.remaining < 6) return null
        const v = reader.read(6)
        if (v >= 45) return null
        text += ALPHANUMERIC[v] as string
      }
      if (fnc1) text = text.replace(/%%|%/g, (m) => (m === '%%' ? '%' : '\x1d'))
      pieces.push(text)
      for (const ch of text) raw.push(ch.charCodeAt(0))
    } else {
      if (reader.remaining < count * 8) return null
      const bytes = new Uint8Array(count)
      for (let i = 0; i < count; i++) bytes[i] = reader.read(8)
      raw.push(...bytes)
      pieces.push(decodeBytes(bytes, eci))
    }
  }
  const modifier = [1, 3, 5][fnc1] as number
  return {
    text: pieces.join(''),
    bytes: Uint8Array.from(raw),
    symbology: `]Q${modifier + (hasEci ? 1 : 0)}`,
  }
}

// --- Decoding a sampled grid ------------------------------------------------------------

function readFormat(grid: Uint8Array, dim: number): { ecc: number; mask: number } | null {
  const at = (x: number, y: number) => grid[y * dim + x] as number
  let copy1 = 0
  for (let i = 0; i <= 5; i++) copy1 |= at(8, i) << i
  copy1 |= at(8, 7) << 6
  copy1 |= at(8, 8) << 7
  copy1 |= at(7, 8) << 8
  for (let i = 9; i < 15; i++) copy1 |= at(14 - i, 8) << i
  let copy2 = 0
  for (let i = 0; i < 8; i++) copy2 |= at(dim - 1 - i, 8) << i
  for (let i = 8; i < 15; i++) copy2 |= at(8, dim - 15 + i) << i
  const hit = closest(FORMAT_CODES, copy1, 3) ?? closest(FORMAT_CODES, copy2, 3)
  return hit ? { ecc: ECC_FROM_FORMAT[hit.ecc] as number, mask: hit.mask } : null
}

function readVersion(grid: Uint8Array, dim: number): number | null {
  const at = (x: number, y: number) => grid[y * dim + x] as number
  let a = 0
  let b = 0
  for (let i = 0; i < 18; i++) {
    const x = dim - 11 + (i % 3)
    const y = Math.floor(i / 3)
    a |= at(x, y) << i
    b |= at(y, x) << i
  }
  const hit = closest(VERSION_CODES, a, 3) ?? closest(VERSION_CODES, b, 3)
  return hit ? hit.version : null
}

function decodeGrid(
  grid: Uint8Array,
  version: number,
):
  | (NonNullable<ReturnType<typeof parseData>> & { ecc: number; mask: number; corrected: number })
  | null {
  const dim = version * 4 + 17
  const format = readFormat(grid, dim)
  if (!format) return null
  const { ecc, mask } = format

  // Reuse the encoder's layout to learn which modules carry data.
  const layout = buildMatrix(
    version,
    ecc,
    new Array(getNumDataCodewords(version, ecc)).fill(0),
    0,
  ).types

  const rawCodewords = Math.floor(getNumRawDataModules(version) / 8)
  const codewords = new Uint8Array(rawCodewords)
  let bit = 0
  for (let right = dim - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5
    for (let vert = 0; vert < dim; vert++) {
      for (let j = 0; j < 2; j++) {
        const x = right - j
        const upward = ((right + 1) & 2) === 0
        const y = upward ? dim - 1 - vert : vert
        if (layout[y * dim + x] === ModuleType.Data && bit < rawCodewords * 8) {
          let v = grid[y * dim + x] as number
          if (maskInverts(mask, x, y)) v ^= 1
          codewords[bit >>> 3] = (codewords[bit >>> 3] as number) | (v << (7 - (bit & 7)))
          bit++
        }
      }
    }
  }

  // Undo the interleaving: data codewords round-robin across blocks, then check codewords.
  const numBlocks = NUM_ERROR_CORRECTION_BLOCKS[ecc]?.[version] as number
  const eccLen = ECC_CODEWORDS_PER_BLOCK[ecc]?.[version] as number
  const shortBlocks = numBlocks - (rawCodewords % numBlocks)
  const shortLen = Math.floor(rawCodewords / numBlocks)
  const dataLen = (b: number) => shortLen - eccLen + (b < shortBlocks ? 0 : 1)
  const blocks: Uint8Array[] = []
  for (let b = 0; b < numBlocks; b++)
    blocks.push(new Uint8Array(shortLen + (b < shortBlocks ? 0 : 1)))
  let k = 0
  for (let i = 0; i < dataLen(numBlocks - 1); i++) {
    for (let b = 0; b < numBlocks; b++) {
      if (i < dataLen(b)) (blocks[b] as Uint8Array)[i] = codewords[k++] as number
    }
  }
  for (let i = 0; i < eccLen; i++) {
    for (let b = 0; b < numBlocks; b++)
      (blocks[b] as Uint8Array)[dataLen(b) + i] = codewords[k++] as number
  }

  let corrected = 0
  const data: number[] = []
  for (let b = 0; b < numBlocks; b++) {
    const block = blocks[b] as Uint8Array
    const fixed = correctBlock(block, eccLen)
    if (fixed < 0) return null
    corrected += fixed
    for (let i = 0; i < dataLen(b); i++) data.push(block[i] as number)
  }
  const parsed = parseData(Uint8Array.from(data), version)
  return parsed ? { ...parsed, ecc, mask, corrected } : null
}

// --- Locating and decoding --------------------------------------------------------------

/**
 * How well a transform agrees with the parts of a symbol whose content is known in advance:
 * the three finder patterns, both timing patterns and the alignment pattern.
 */
function structureScore(bm: BitMatrix, transform: Transform, dim: number, version: number): number {
  const dark = (mx: number, my: number) => {
    const p = transform(mx + 0.5, my + 0.5)
    return bm.get(Math.floor(p.x), Math.floor(p.y))
  }
  let score = 0
  for (const [ox, oy] of [
    [0, 0],
    [dim - 7, 0],
    [0, dim - 7],
  ] as const) {
    for (let y = 0; y < 7; y++) {
      for (let x = 0; x < 7; x++) {
        const edge = x === 0 || y === 0 || x === 6 || y === 6
        const core = x >= 2 && x <= 4 && y >= 2 && y <= 4
        if (dark(ox + x, oy + y) === (edge || core)) score++
      }
    }
  }
  for (let i = 8; i < dim - 8; i++) {
    if (dark(i, 6) === (i % 2 === 0)) score++
    if (dark(6, i) === (i % 2 === 0)) score++
  }
  if (version >= 2) {
    for (let y = -2; y <= 2; y++) {
      for (let x = -2; x <= 2; x++) {
        if (dark(dim - 7 + x, dim - 7 + y) === (Math.max(Math.abs(x), Math.abs(y)) !== 1)) score++
      }
    }
  }
  return score
}

const unit = (v: Point): Point => {
  const n = Math.hypot(v.x, v.y) || 1
  return { x: v.x / n, y: v.y / n }
}

function tryDecode(bm: BitMatrix, triple: ReturnType<typeof findTriples>[number]): QrScan | null {
  const { topLeft: tl, topRight: tr, bottomLeft: bl } = triple
  // Runs measured along image axes are stretched by 1/cos(phi) when the symbol is rotated.
  const theta = Math.atan2(tr.y - tl.y, tr.x - tl.x)
  const phi = theta - Math.round(theta / (Math.PI / 2)) * (Math.PI / 2)
  const moduleSize = ((tl.size + tr.size + bl.size) / 3) * Math.cos(phi)
  const estimate =
    (Math.hypot(tr.x - tl.x, tr.y - tl.y) + Math.hypot(bl.x - tl.x, bl.y - tl.y)) / 2 / moduleSize +
    7
  const base = Math.round((estimate - 17) / 4)
  const versions = [base, base + 1, base - 1, base + 2, base - 2].filter(
    (v, i, a) => v >= 1 && v <= 40 && a.indexOf(v) === i,
  )

  for (const version of versions) {
    const dim = version * 4 + 17
    const corner = { x: dim - 3.5, y: dim - 3.5 }
    const anchor = version >= 2 ? { x: dim - 6.5, y: dim - 6.5 } : corner
    const src: Point[] = [
      { x: 3.5, y: 3.5 },
      { x: dim - 3.5, y: 3.5 },
      { x: 3.5, y: dim - 3.5 },
      anchor,
    ]
    const affine = homography([src[0], src[1], src[2], corner] as Point[], [
      tl,
      tr,
      bl,
      { x: tr.x + bl.x - tl.x, y: tr.y + bl.y - tl.y },
    ])
    if (!affine) continue
    const guess =
      (version >= 2 ? findAlignment(bm, affine, dim, moduleSize) : null) ??
      affine(anchor.x, anchor.y)
    const build = (fourth: Point) => homography(src, [tl, tr, bl, fourth])

    const attempt = (transform: Transform): QrScan | null => {
      const grid = sample(bm, transform, dim)
      if (version >= 7 && readVersion(grid, dim) !== version) return null
      const result = decodeGrid(grid, version)
      if (!result) return null
      const at = (x: number, y: number) => transform(x, y)
      return {
        kind: 'qr',
        text: result.text,
        symbology: result.symbology,
        bytes: result.bytes,
        version,
        ecc: ECC_BY_ORDINAL[result.ecc] as QrEcc,
        maskPattern: result.mask,
        corners: [at(0, 0), at(dim, 0), at(dim, dim), at(0, dim)],
        correctedErrors: result.corrected,
      }
    }

    const first = build(guess)
    if (first) {
      const scan = attempt(first)
      if (scan) return scan
    }

    // A genuine finder triple matches the three 7x7 finder patterns almost perfectly whatever
    // the perspective; chance matches in clutter or noise score near 50%. Skip the costly
    // fallbacks for those.
    if (first && structureScore(bm, first, dim, 1) < 0.7 * 147) continue

    // Fallback 1: least-squares fit through the outer corners of all three finder patterns,
    // which captures perspective far better than three centres alone.
    const ex = unit({ x: tr.x - tl.x, y: tr.y - tl.y })
    const ey = unit({ x: bl.x - tl.x, y: bl.y - tl.y })
    const rings = [
      finderCorners(bm, tl, tl.size, ex, ey),
      finderCorners(bm, tr, tr.size, ex, ey),
      finderCorners(bm, bl, bl.size, ex, ey),
    ]
    if (rings.every((r) => r !== null)) {
      const origins = [
        [0, 0],
        [dim - 7, 0],
        [0, dim - 7],
      ] as const
      const from: Point[] = []
      const to: Point[] = []
      rings.forEach((ring, i) => {
        const [ox, oy] = origins[i] as readonly [number, number]
        ;(ring as Point[]).forEach((corner, k) => {
          from.push({ x: ox + (k % 2 ? 7 : 0), y: oy + (k >= 2 ? 7 : 0) })
          to.push(corner)
        })
      })
      for (const [point, image] of [
        [src[0], tl],
        [src[1], tr],
        [src[2], bl],
        ...(version >= 2 ? ([[anchor, guess]] as const) : []),
      ] as Array<[Point, Point]>) {
        from.push(point)
        to.push(image)
      }
      const transform = homography(from, to)
      if (transform) {
        const scan = attempt(transform)
        if (scan) return scan
      }
    }

    // Fallback 2: move the fourth control point to where the known structure matches best.
    let best = guess
    let bestTransform = first
    let bestScore = bestTransform ? structureScore(bm, bestTransform, dim, version) : -1
    for (let step = moduleSize * 1.5; step >= moduleSize / 8; step /= 2) {
      for (let improved = true, rounds = 0; improved && rounds < 12; rounds++) {
        improved = false
        for (const [dx, dy] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
          [1, 1],
          [-1, -1],
          [1, -1],
          [-1, 1],
        ] as const) {
          const candidate = { x: best.x + dx * step, y: best.y + dy * step }
          const transform = build(candidate)
          if (!transform) continue
          const score = structureScore(bm, transform, dim, version)
          if (score > bestScore) {
            bestScore = score
            best = candidate
            bestTransform = transform
            improved = true
          }
        }
      }
    }
    if (bestTransform && best !== guess) {
      const scan = attempt(bestTransform)
      if (scan) return scan
    }
  }
  return null
}

/** Options for `decodeQR`. */
export interface ReadQrOptions {
  /**
   * Retry on enlarged copies of the image when nothing is found, which helps with symbols only
   * a pixel or two per module. Costs time on images without a code; turn it off for video frames.
   * @default true
   */
  upscale?: boolean
  /**
   * `'auto'` (default) also tries light-on-dark codes when the normal pass finds nothing,
   * `'never'` skips that, `'only'` tries only light-on-dark.
   */
  invert?: 'auto' | 'never' | 'only'
}

/**
 * Finds and decodes a QR Code in an image. Handles rotation, perspective, uneven lighting and
 * damage within the code's error-correction capacity.
 *
 * @returns the decoded symbol, or `null` if none could be read.
 */
export function decodeQR(image: ImageLike, options: ReadQrOptions = {}): QrScan | null {
  const lum = toLuminance(image)
  const mode = options.invert ?? 'auto'

  const attempt = (pixels: Uint8Array, width: number, height: number): QrScan | null => {
    const dark = binarize(pixels, width, height)
    const passes: BitMatrix[] = []
    if (mode !== 'only') passes.push(dark)
    if (mode !== 'never') passes.push(dark.inverted())
    for (const bm of passes) {
      for (const triple of findTriples(findFinders(bm)).slice(0, 4)) {
        const scan = tryDecode(bm, triple)
        if (scan) return scan
      }
    }
    return null
  }

  const direct = attempt(lum, image.width, image.height)
  if (direct) return direct

  // Very small symbols (a couple of pixels per module) read better when enlarged.
  for (const factor of options.upscale === false ? [] : [2, 3, 4]) {
    if (image.width * image.height * factor * factor > 4_000_000) break
    const scan = attempt(
      upscale(lum, image.width, image.height, factor),
      image.width * factor,
      image.height * factor,
    )
    if (scan) {
      const corners = scan.corners.map((p) => ({
        x: p.x / factor,
        y: p.y / factor,
      })) as QrScan['corners']
      return { ...scan, corners }
    }
  }
  return null
}
