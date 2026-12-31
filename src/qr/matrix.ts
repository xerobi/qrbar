// Copyright (c) 2026 Xerobi Labs (https://xerobi.com)
// SPDX-License-Identifier: MIT
// Author: Anis Afifi

/**
 * Builds the QR Code module grid: function patterns, codeword placement, masking and
 * automatic mask selection (ISO/IEC 18004, Model 2).
 */

import { computeDivisor, computeRemainder } from './reed-solomon.ts'
import {
  ECC_CODEWORDS_PER_BLOCK,
  ECC_FORMAT_BITS,
  getNumDataCodewords,
  getNumRawDataModules,
  NUM_ERROR_CORRECTION_BLOCKS,
} from './tables.ts'

//  -----------------------------------------------------------------------------------------------------

/** What each module of a symbol is for. Useful for custom styling (e.g. rounded finders). */
export const ModuleType = {
  /** Encoded data or error correction. */
  Data: 0,
  /** Format/version information and the dark module. */
  Function: 1,
  /** Finder pattern (including its separator). */
  Position: 2,
  /** Timing pattern. */
  Timing: 3,
  /** Alignment pattern. */
  Alignment: 4,
} as const
export type ModuleType = (typeof ModuleType)[keyof typeof ModuleType]

/** Module grid of a QR symbol and the role of each module. */
export interface RawMatrix {
  size: number
  mask: number
  /** Row-major, 1 = dark. */
  modules: Uint8Array
  /** Row-major {@link ModuleType} values. */
  types: Uint8Array
}

const PENALTY_N1 = 3
const PENALTY_N2 = 3
const PENALTY_N3 = 40
const PENALTY_N4 = 10

/** Whether mask pattern `mask` (0-7) flips the data module at column `x`, row `y`. */
export function maskInverts(mask: number, x: number, y: number): boolean {
  switch (mask) {
    case 0:
      return (x + y) % 2 === 0
    case 1:
      return y % 2 === 0
    case 2:
      return x % 3 === 0
    case 3:
      return (x + y) % 3 === 0
    case 4:
      return (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0
    case 5:
      return ((x * y) % 2) + ((x * y) % 3) === 0
    case 6:
      return (((x * y) % 2) + ((x * y) % 3)) % 2 === 0
    default:
      return (((x + y) % 2) + ((x * y) % 3)) % 2 === 0
  }
}

function getBit(x: number, i: number): number {
  return (x >>> i) & 1
}

function alignmentPositions(version: number, size: number): number[] {
  if (version === 1) return []
  const count = Math.floor(version / 7) + 2
  const step = version === 32 ? 26 : Math.ceil((version * 4 + 4) / (count * 2 - 2)) * 2
  const result = [6]
  for (let pos = size - 7; result.length < count; pos -= step) result.splice(1, 0, pos)
  return result
}

/** Builds the module grid of a QR symbol from its codewords. */
export function buildMatrix(
  version: number,
  ecc: number,
  dataCodewords: readonly number[],
  maskChoice: number,
): RawMatrix {
  const size = version * 4 + 17
  const modules = new Uint8Array(size * size)
  const types = new Uint8Array(size * size)

  const setFunction = (x: number, y: number, dark: number, type: number = ModuleType.Function) => {
    modules[y * size + x] = dark
    types[y * size + x] = type
  }

  const drawFormatBits = (mask: number) => {
    const data = ((ECC_FORMAT_BITS[ecc] as number) << 3) | mask
    let rem = data
    for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537)
    const bits = ((data << 10) | rem) ^ 0x5412

    for (let i = 0; i <= 5; i++) setFunction(8, i, getBit(bits, i))
    setFunction(8, 7, getBit(bits, 6))
    setFunction(8, 8, getBit(bits, 7))
    setFunction(7, 8, getBit(bits, 8))
    for (let i = 9; i < 15; i++) setFunction(14 - i, 8, getBit(bits, i))

    for (let i = 0; i < 8; i++) setFunction(size - 1 - i, 8, getBit(bits, i))
    for (let i = 8; i < 15; i++) setFunction(8, size - 15 + i, getBit(bits, i))
    setFunction(8, size - 8, 1) // always dark
  }

  const drawVersion = () => {
    if (version < 7) return
    let rem = version
    for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25)
    const bits = (version << 12) | rem
    for (let i = 0; i < 18; i++) {
      const color = getBit(bits, i)
      const a = size - 11 + (i % 3)
      const b = Math.floor(i / 3)
      setFunction(a, b, color)
      setFunction(b, a, color)
    }
  }

  const drawFinder = (cx: number, cy: number) => {
    for (let dy = -4; dy <= 4; dy++) {
      for (let dx = -4; dx <= 4; dx++) {
        const dist = Math.max(Math.abs(dx), Math.abs(dy))
        const x = cx + dx
        const y = cy + dy
        if (x >= 0 && x < size && y >= 0 && y < size) {
          setFunction(x, y, dist !== 2 && dist !== 4 ? 1 : 0, ModuleType.Position)
        }
      }
    }
  }

  const drawAlignment = (cx: number, cy: number) => {
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        const dark = Math.max(Math.abs(dx), Math.abs(dy)) !== 1 ? 1 : 0
        setFunction(cx + dx, cy + dy, dark, ModuleType.Alignment)
      }
    }
  }

  // --- Function patterns
  for (let i = 0; i < size; i++) {
    setFunction(6, i, i % 2 === 0 ? 1 : 0, ModuleType.Timing)
    setFunction(i, 6, i % 2 === 0 ? 1 : 0, ModuleType.Timing)
  }
  drawFinder(3, 3)
  drawFinder(size - 4, 3)
  drawFinder(3, size - 4)
  const align = alignmentPositions(version, size)
  const last = align.length - 1
  for (let i = 0; i <= last; i++) {
    for (let j = 0; j <= last; j++) {
      if ((i === 0 && j === 0) || (i === 0 && j === last) || (i === last && j === 0)) continue
      drawAlignment(align[i] as number, align[j] as number)
    }
  }
  drawFormatBits(0) // placeholder, overwritten below
  drawVersion()

  // --- Error correction + interleaving
  if (dataCodewords.length !== getNumDataCodewords(version, ecc)) {
    throw new RangeError('Invalid data codeword count')
  }
  const numBlocks = NUM_ERROR_CORRECTION_BLOCKS[ecc][version] as number
  const blockEccLen = ECC_CODEWORDS_PER_BLOCK[ecc][version] as number
  const rawCodewords = Math.floor(getNumRawDataModules(version) / 8)
  const numShortBlocks = numBlocks - (rawCodewords % numBlocks)
  const shortBlockLen = Math.floor(rawCodewords / numBlocks)

  const blocks: number[][] = []
  const divisor = computeDivisor(blockEccLen)
  for (let i = 0, k = 0; i < numBlocks; i++) {
    const dat = dataCodewords.slice(
      k,
      k + shortBlockLen - blockEccLen + (i < numShortBlocks ? 0 : 1),
    )
    k += dat.length
    const parity = computeRemainder(dat, divisor)
    const block = dat.slice()
    if (i < numShortBlocks) block.push(0)
    for (const b of parity) block.push(b)
    blocks.push(block)
  }
  const codewords: number[] = []
  for (let i = 0; i < (blocks[0] as number[]).length; i++) {
    blocks.forEach((block, j) => {
      if (i !== shortBlockLen - blockEccLen || j >= numShortBlocks)
        codewords.push(block[i] as number)
    })
  }

  // --- Draw codewords in the zigzag order
  let bit = 0
  const totalBits = codewords.length * 8
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5
    for (let vert = 0; vert < size; vert++) {
      for (let j = 0; j < 2; j++) {
        const x = right - j
        const upward = ((right + 1) & 2) === 0
        const y = upward ? size - 1 - vert : vert
        if (types[y * size + x] === ModuleType.Data && bit < totalBits) {
          modules[y * size + x] = getBit(codewords[bit >>> 3] as number, 7 - (bit & 7))
          bit++
        }
      }
    }
  }

  // --- Masking
  const applyMask = (mask: number) => {
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const idx = y * size + x
        if (types[idx] === ModuleType.Data && maskInverts(mask, x, y)) modules[idx] ^= 1
      }
    }
  }

  const finderPenaltyAddHistory = (runLength: number, history: number[]) => {
    if (history[0] === 0) runLength += size // light border before the first run
    history.pop()
    history.unshift(runLength)
  }
  const finderPenaltyCount = (history: number[]): number => {
    const n = history[1] as number
    const core =
      n > 0 && history[2] === n && history[3] === n * 3 && history[4] === n && history[5] === n
    return (
      (core && (history[0] as number) >= n * 4 && (history[6] as number) >= n ? 1 : 0) +
      (core && (history[6] as number) >= n * 4 && (history[0] as number) >= n ? 1 : 0)
    )
  }
  const finderPenaltyTerminate = (color: number, runLength: number, history: number[]): number => {
    if (color) {
      finderPenaltyAddHistory(runLength, history)
      runLength = 0
    }
    runLength += size // light border after the last run
    finderPenaltyAddHistory(runLength, history)
    return finderPenaltyCount(history)
  }

  const penaltyScore = (): number => {
    let result = 0
    for (let line = 0; line < size; line++) {
      for (const horizontal of [true, false]) {
        let runColor = 0
        let run = 0
        const history = [0, 0, 0, 0, 0, 0, 0]
        for (let k = 0; k < size; k++) {
          const color = modules[horizontal ? line * size + k : k * size + line] as number
          if (color === runColor) {
            run++
            if (run === 5) result += PENALTY_N1
            else if (run > 5) result++
          } else {
            finderPenaltyAddHistory(run, history)
            if (!runColor) result += finderPenaltyCount(history) * PENALTY_N3
            runColor = color
            run = 1
          }
        }
        result += finderPenaltyTerminate(runColor, run, history) * PENALTY_N3
      }
    }
    for (let y = 0; y < size - 1; y++) {
      for (let x = 0; x < size - 1; x++) {
        const c = modules[y * size + x]
        if (
          c === modules[y * size + x + 1] &&
          c === modules[(y + 1) * size + x] &&
          c === modules[(y + 1) * size + x + 1]
        ) {
          result += PENALTY_N2
        }
      }
    }
    let dark = 0
    for (let i = 0; i < modules.length; i++) dark += modules[i] as number
    const total = size * size
    const k = Math.ceil(Math.abs(dark * 20 - total * 10) / total) - 1
    return result + k * PENALTY_N4
  }

  let mask = maskChoice
  if (mask === -1) {
    let minPenalty = Number.POSITIVE_INFINITY
    for (let i = 0; i < 8; i++) {
      applyMask(i)
      drawFormatBits(i)
      const penalty = penaltyScore()
      if (penalty < minPenalty) {
        mask = i
        minPenalty = penalty
      }
      applyMask(i) // XOR again to undo
    }
  }
  applyMask(mask)
  drawFormatBits(mask)

  return { size, mask, modules, types }
}
