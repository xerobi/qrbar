// Copyright (c) 2026 Xerobi Labs (https://xerobi.com)
// SPDX-License-Identifier: MIT
// Author: Anis Afifi

/**
 * Reed-Solomon error correction over GF(2^8) with the QR Code polynomial 0x11D.
 * Multiplication uses log/antilog tables instead of bit-by-bit arithmetic.
 */

/** Antilog and log tables of GF(256); EXP is doubled so sums of logs need no modulo. */
export const EXP = new Uint8Array(512)
/** Logarithm table for GF(256). */
export const LOG = new Uint8Array(256)

{
  let x = 1
  for (let i = 0; i < 255; i++) {
    EXP[i] = x
    LOG[x] = i
    x <<= 1
    if (x & 0x100) x ^= 0x11d
  }
  for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255]
}

/** Multiplies two elements of GF(256). */
export function multiply(a: number, b: number): number {
  return a === 0 || b === 0 ? 0 : EXP[LOG[a] + LOG[b]]
}

/**
 * Generator polynomial of the given degree, without its (always 1) leading term.
 * Coefficients are stored from highest to lowest power.
 */
export function computeDivisor(degree: number): Uint8Array {
  const result = new Uint8Array(degree)
  result[degree - 1] = 1
  let root = 1
  for (let i = 0; i < degree; i++) {
    for (let j = 0; j < degree; j++) {
      result[j] = multiply(result[j], root)
      if (j + 1 < degree) result[j] ^= result[j + 1]
    }
    root = multiply(root, 2)
  }
  return result
}

/** Remainder of `data` divided by `divisor`: the error correction codewords. */
export function computeRemainder(data: ArrayLike<number>, divisor: Uint8Array): Uint8Array {
  const degree = divisor.length
  const result = new Uint8Array(degree)
  for (let i = 0; i < data.length; i++) {
    const factor = data[i] ^ result[0]
    result.copyWithin(0, 1)
    result[degree - 1] = 0
    for (let j = 0; j < degree; j++) result[j] ^= multiply(divisor[j], factor)
  }
  return result
}
