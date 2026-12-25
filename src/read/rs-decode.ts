// Copyright (c) 2026 Xerobi Labs (https://xerobi.com)
// SPDX-License-Identifier: MIT
// Author: Anis Afifi

/**
 * Reed-Solomon error correction (decoder) over GF(256), as used by QR Codes:
 * Berlekamp-Massey for the error locator, Chien search for positions, Forney for values.
 */

import { EXP, LOG, multiply } from '../qr/reed-solomon.ts'

//  -----------------------------------------------------------------------------------------------------

function divide(a: number, b: number): number {
  return a === 0 ? 0 : (EXP[(LOG[a] as number) + 255 - (LOG[b] as number)] as number)
}

/**
 * Corrects `block` (data followed by `eccLength` check codewords) in place.
 * @returns the number of corrected codewords, or -1 if the block is unrecoverable.
 */
export function correctBlock(block: Uint8Array, eccLength: number): number {
  const n = block.length

  const syndromes = new Array<number>(eccLength).fill(0)
  let clean = true
  for (let j = 0; j < eccLength; j++) {
    const root = EXP[j] as number
    let acc = 0
    for (let i = 0; i < n; i++) acc = multiply(acc, root) ^ (block[i] as number)
    syndromes[j] = acc
    if (acc !== 0) clean = false
  }
  if (clean) return 0

  // Berlekamp-Massey: find the error locator polynomial (lowest power first).
  let locator = [1]
  let previous = [1]
  let length = 0
  let shift = 1
  let lastDiscrepancy = 1
  for (let i = 0; i < eccLength; i++) {
    let d = syndromes[i] as number
    for (let k = 1; k <= length; k++) d ^= multiply(locator[k] ?? 0, syndromes[i - k] as number)
    if (d === 0) {
      shift++
      continue
    }
    const scale = divide(d, lastDiscrepancy)
    const next = locator.slice()
    while (next.length < previous.length + shift) next.push(0)
    for (let k = 0; k < previous.length; k++) {
      next[k + shift] = (next[k + shift] as number) ^ multiply(scale, previous[k] as number)
    }
    if (2 * length <= i) {
      previous = locator
      length = i + 1 - length
      lastDiscrepancy = d
      shift = 1
    } else {
      shift++
    }
    locator = next
  }
  while (locator.length > 1 && locator[locator.length - 1] === 0) locator.pop()
  if (length * 2 > eccLength || locator.length - 1 !== length) return -1

  // Chien search: position p (power of x) is in error if locator(alpha^-p) = 0.
  const positions: number[] = []
  for (let p = 0; p < n; p++) {
    const xInv = EXP[(255 - (p % 255)) % 255] as number
    let value = 0
    let power = 1
    for (const coefficient of locator) {
      value ^= multiply(coefficient, power)
      power = multiply(power, xInv)
    }
    if (value === 0) positions.push(p)
  }
  if (positions.length !== length) return -1

  // Forney: omega = syndromes * locator mod x^eccLength.
  const omega = new Array<number>(eccLength).fill(0)
  for (let i = 0; i < eccLength; i++) {
    for (let k = 0; k < locator.length && k <= i; k++) {
      omega[i] = (omega[i] as number) ^ multiply(locator[k] as number, syndromes[i - k] as number)
    }
  }
  for (const p of positions) {
    const x = EXP[p % 255] as number
    const xInv = EXP[(255 - (p % 255)) % 255] as number
    let top = 0
    let power = 1
    for (const coefficient of omega) {
      top ^= multiply(coefficient, power)
      power = multiply(power, xInv)
    }
    // formal derivative of the locator (odd terms only in characteristic 2)
    let bottom = 0
    power = 1
    for (let k = 1; k < locator.length; k += 2) {
      bottom ^= multiply(locator[k] as number, power)
      power = multiply(power, multiply(xInv, xInv))
    }
    if (bottom === 0) return -1
    const index = n - 1 - p
    block[index] = (block[index] as number) ^ multiply(x, divide(top, bottom))
  }

  // Verify: every syndrome must now be zero.
  for (let j = 0; j < eccLength; j++) {
    const root = EXP[j] as number
    let acc = 0
    for (let i = 0; i < n; i++) acc = multiply(acc, root) ^ (block[i] as number)
    if (acc !== 0) return -1
  }
  return positions.length
}
