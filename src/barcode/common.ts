// Copyright (c) 2026 Xerobi Labs (https://xerobi.com)
// SPDX-License-Identifier: MIT
// Author: Anis Afifi

/** A piece of human-readable text under a barcode. */
export interface BarcodeLabel {
  /** Text to print. */
  text: string
  /** First module (inclusive) of the span the text is centred under. May be negative. */
  start: number
  /** Last module (exclusive) of the span. May exceed the symbol width. */
  end: number
}

/** What a symbology encoder produces. */
export interface EncodedBarcode {
  /** Data as encoded, including any generated check digit. */
  text: string
  /** `true` = bar, `false` = space. Excludes the quiet zone. */
  modules: boolean[]
  /** Human-readable text groups. Defaults to one label spanning the whole symbol. */
  labels?: BarcodeLabel[]
  /** Module ranges `[start, end)` whose bars extend down through the text (EAN/UPC guards). */
  guards?: Array<[number, number]>
}

/**
 * Expands alternating bar/space widths into modules.
 * @param widths widths in modules, starting with a bar
 */
export function widthsToModules(widths: ArrayLike<number>, out: boolean[] = []): boolean[] {
  let bar = true
  for (let i = 0; i < widths.length; i++) {
    for (let w = 0; w < (widths[i] as number); w++) out.push(bar)
    bar = !bar
  }
  return out
}

/** Expands a string of `1` (bar) and `0` (space) modules. */
export function bitsToModules(bits: string, out: boolean[] = []): boolean[] {
  for (const ch of bits) out.push(ch === '1')
  return out
}

/** Expands a string of widths such as `"212222"` (digits are module counts). */
export function digitWidthsToModules(widths: string, out: boolean[] = []): boolean[] {
  return widthsToModules(Array.from(widths, Number), out)
}

/** Checks that a value is all digits with an allowed length, and returns it. */
export function requireDigits(value: string, name: string, lengths: readonly number[]): string {
  const digits = typeof value === 'string' ? value.replace(/[\s-]/g, '') : ''
  if (!/^\d+$/.test(digits)) fail(`${name} accepts digits only (got "${value}")`)
  if (!lengths.includes(digits.length)) {
    fail(`${name} needs ${lengths.join(' or ')} digits (got ${digits.length})`)
  }
  return digits
}

/** Throws an error for invalid barcode input. */
export function fail(message: string): never {
  throw new RangeError(message)
}

/** GS1 mod-10 check digit for a string of digits that does not yet include it. */
export function gs1CheckDigit(digits: string): number {
  let sum = 0
  for (let i = 0; i < digits.length; i++) {
    const digit = Number(digits[digits.length - 1 - i])
    sum += digit * (i % 2 === 0 ? 3 : 1)
  }
  return (10 - (sum % 10)) % 10
}

/**
 * Accepts `body` digits, or `body + check digit`, and returns the full string.
 * @throws {RangeError} if a supplied check digit is wrong.
 */
export function withGs1CheckDigit(digits: string, bodyLength: number, name: string): string {
  if (digits.length === bodyLength) return digits + gs1CheckDigit(digits)
  const expected = gs1CheckDigit(digits.slice(0, bodyLength))
  if (Number(digits[bodyLength]) !== expected) {
    fail(`${name}: invalid check digit (expected ${expected}, got ${digits[bodyLength]})`)
  }
  return digits
}
