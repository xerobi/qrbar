// Copyright (c) 2026 Xerobi Labs (https://xerobi.com)
// SPDX-License-Identifier: MIT
// Author: Anis Afifi

import type { BarcodeResult } from '../barcode/index.ts'
import { encodeQR, type QrInput, type QrOptions, type QrResult } from '../qr/encode.ts'

//  -----------------------------------------------------------------------------------------------------

/** A symbol ready to render: an encoded QR code or barcode. */
export type Code = QrResult | BarcodeResult

/** Anything the renderers accept: an encoded symbol, or text/bytes to encode as a QR code. */
export type RenderInput = Code | QrInput

/** Options shared by all renderers. */
export interface RenderOptions extends QrOptions {
  /**
   * Quiet zone around the symbol, in modules. Scanners need it to find the symbol.
   * Defaults to 4 for QR codes (the standard) and 10 for barcodes.
   */
  border?: number
  /** Swap dark and light. */
  invert?: boolean
}

/** Tells whether the input is already encoded. */
export function isSymbol(input: unknown): input is Code {
  const kind = (input as { kind?: unknown } | null)?.kind
  return typeof input === 'object' && input !== null && (kind === 'qr' || kind === 'barcode')
}

/** Encodes raw text/bytes as a QR code; passes encoded symbols through. */
export function resolveSymbol(input: RenderInput, options: QrOptions): Code {
  return isSymbol(input) ? input : encodeQR(input, options)
}

/** Returns the quiet zone width, applying the default for the symbol kind. */
export function resolveBorder(symbol: Code, border: number | undefined): number {
  const value = border ?? (symbol.kind === 'qr' ? 4 : 10)
  if (!Number.isFinite(value) || value < 0) throw new RangeError('border must be zero or greater')
  return Math.floor(value)
}

/** Dark-module matrix of a symbol including its quiet zone. Barcodes get `rows` identical rows. */
export function symbolGrid(
  symbol: Code,
  border: number,
  invert: boolean,
  rows: number,
): boolean[][] {
  const flip = (v: boolean) => v !== invert
  if (symbol.kind === 'qr') {
    const size = symbol.size + border * 2
    const grid: boolean[][] = []
    for (let y = 0; y < size; y++) {
      const row: boolean[] = []
      for (let x = 0; x < size; x++) {
        const inside = x >= border && y >= border && x < size - border && y < size - border
        row.push(flip(inside ? (symbol.data[y - border]?.[x - border] ?? false) : false))
      }
      grid.push(row)
    }
    return grid
  }
  const line: boolean[] = [
    ...Array<boolean>(border).fill(false),
    ...symbol.modules,
    ...Array<boolean>(border).fill(false),
  ].map(flip)
  return Array.from({ length: rows }, () => line.slice())
}
