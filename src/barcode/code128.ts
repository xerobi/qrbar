// Copyright (c) 2026 Xerobi Labs (https://xerobi.com)
// SPDX-License-Identifier: MIT
// Author: Anis Afifi

import { digitWidthsToModules, type EncodedBarcode, fail } from './common.ts'

//  -----------------------------------------------------------------------------------------------------

/** Bar/space widths of the 107 symbols, in modules. Index = symbol value (106 = stop). */
export const CODE128_PATTERNS = [
  '212222',
  '222122',
  '222221',
  '121223',
  '121322',
  '131222',
  '122213',
  '122312',
  '132212',
  '221213',
  '221312',
  '231212',
  '112232',
  '122132',
  '122231',
  '113222',
  '123122',
  '123221',
  '223211',
  '221132',
  '221231',
  '213212',
  '223112',
  '312131',
  '311222',
  '321122',
  '321221',
  '312212',
  '322112',
  '322211',
  '212123',
  '212321',
  '232121',
  '111323',
  '131123',
  '131321',
  '112313',
  '132113',
  '132311',
  '211313',
  '231113',
  '231311',
  '112133',
  '112331',
  '132131',
  '113123',
  '113321',
  '133121',
  '313121',
  '211331',
  '231131',
  '213113',
  '213311',
  '213131',
  '311123',
  '311321',
  '331121',
  '312113',
  '312311',
  '332111',
  '314111',
  '221411',
  '431111',
  '111224',
  '111422',
  '121124',
  '121421',
  '141122',
  '141221',
  '112214',
  '112412',
  '122114',
  '122411',
  '142112',
  '142211',
  '241211',
  '221114',
  '413111',
  '241112',
  '134111',
  '111242',
  '121142',
  '121241',
  '114212',
  '124112',
  '124211',
  '411212',
  '421112',
  '421211',
  '212141',
  '214121',
  '412121',
  '111143',
  '111341',
  '131141',
  '114113',
  '114311',
  '411113',
  '411311',
  '113141',
  '114131',
  '311141',
  '411131',
  '211412',
  '211214',
  '211232',
  '2331112',
] as const

const CODE_C = 99
const CODE_B = 100
const CODE_A = 101
const START_A = 103
const START_B = 104
const START_C = 105
const STOP = 106

type CodeSet = 'A' | 'B' | 'C'
const SETS: readonly CodeSet[] = ['C', 'B', 'A'] // tie-break order
const START: Record<CodeSet, number> = { A: START_A, B: START_B, C: START_C }
const LATCH: Record<CodeSet, number> = { A: CODE_A, B: CODE_B, C: CODE_C }

function symbolValue(set: 'A' | 'B', code: number): number {
  return set === 'A' && code < 32 ? code + 64 : code - 32
}

/** Code 128 with automatic switching between sets A, B and C for the shortest symbol. */
export function encodeCode128(value: string): EncodedBarcode {
  if (typeof value !== 'string' || value === '') fail('code128: value must not be empty')
  const codes = Array.from(value, (ch) => ch.charCodeAt(0))
  if (Array.from(value).length !== value.length || codes.some((c) => c > 127)) {
    fail('code128: only ASCII characters (0-127) are supported')
  }
  const n = codes.length

  const canConsume = (set: CodeSet, i: number): number => {
    const c = codes[i] as number
    if (set === 'C') {
      const isDigit = (x: number | undefined) => x !== undefined && x >= 48 && x <= 57
      return isDigit(c) && isDigit(codes[i + 1]) ? 2 : 0
    }
    return set === 'A' ? (c <= 95 ? 1 : 0) : c >= 32 ? 1 : 0
  }

  // best[i * 3 + s]: fewest symbols to encode codes[i..] when already in SETS[s]
  const INF = 1e9
  const best = new Array<number>((n + 3) * 3).fill(0)
  const consumeCost = (i: number, s: number): number => {
    const used = canConsume(SETS[s] as CodeSet, i)
    return used === 0 ? INF : 1 + (best[(i + used) * 3 + s] as number)
  }
  for (let i = n - 1; i >= 0; i--) {
    for (let s = 0; s < 3; s++) {
      let cost = consumeCost(i, s)
      for (let t = 0; t < 3; t++) if (t !== s) cost = Math.min(cost, 1 + consumeCost(i, t))
      best[i * 3 + s] = cost
    }
  }

  let current = 0
  for (let s = 1; s < 3; s++) if (consumeCost(0, s) < consumeCost(0, current)) current = s
  const values: number[] = [START[SETS[current] as CodeSet]]
  for (let i = 0; i < n; ) {
    const stay = consumeCost(i, current)
    let switchTo = -1
    let switchCost = INF
    for (let t = 0; t < 3; t++) {
      if (t !== current && 1 + consumeCost(i, t) < switchCost) {
        switchCost = 1 + consumeCost(i, t)
        switchTo = t
      }
    }
    if (stay > switchCost) {
      current = switchTo
      values.push(LATCH[SETS[current] as CodeSet])
    }
    const set = SETS[current] as CodeSet
    if (set === 'C') {
      values.push(((codes[i] as number) - 48) * 10 + ((codes[i + 1] as number) - 48))
      i += 2
    } else {
      values.push(symbolValue(set, codes[i] as number))
      i += 1
    }
  }

  let checksum = values[0] as number
  for (let k = 1; k < values.length; k++) checksum += (values[k] as number) * k
  values.push(checksum % 103, STOP)

  const modules: boolean[] = []
  for (const v of values) digitWidthsToModules(CODE128_PATTERNS[v] as string, modules)
  return { text: value, modules }
}
