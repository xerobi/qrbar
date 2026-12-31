// Copyright (c) 2026 Xerobi Labs (https://xerobi.com)
// SPDX-License-Identifier: MIT
// Author: Anis Afifi

import {
  type RenderInput,
  type RenderOptions,
  resolveBorder,
  resolveSymbol,
  symbolGrid,
} from './input.ts'

//  -----------------------------------------------------------------------------------------------------

/** Options shared by the text renderers. */
export interface TextOptions extends RenderOptions {
  /** Lines of bars for a barcode. @default 4 */
  height?: number
  /** Print the human-readable value under a barcode. @default true */
  text?: boolean
}

/** Options for `renderUnicode`. */
export interface UnicodeOptions extends TextOptions {
  /** Glyph(s) for a dark module. @default '  ' (QR) / ' ' (barcode) */
  darkChar?: string
  /** Glyph(s) for a light module. @default '██' (QR) / '█' (barcode) */
  lightChar?: string
}

/** Options for `renderUnicodeCompact`. */
export interface CompactOptions extends TextOptions {
  /**
   * Emit ANSI colours (black on white) so the code looks right on any terminal theme.
   * Without it, light modules are drawn with ink, which suits dark terminals.
   * @default false
   */
  ansi?: boolean
}

function prepare(input: RenderInput, options: TextOptions, rows: number) {
  const symbol = resolveSymbol(input, options)
  const border = resolveBorder(symbol, options.border)
  const grid = symbolGrid(symbol, border, options.invert ?? false, rows)
  return { symbol, grid, width: grid[0]?.length ?? 0 }
}

function caption(
  symbol: ReturnType<typeof resolveSymbol>,
  options: TextOptions,
  width: number,
  scale: number,
) {
  if (symbol.kind !== 'barcode' || options.text === false) return []
  const total = width * scale
  const pad = Math.max(0, Math.floor((total - symbol.text.length) / 2))
  return [' '.repeat(pad) + symbol.text]
}

/**
 * Renders a symbol as full-block text. Light modules are drawn with ink (`█`), which looks
 * right on dark terminals; pass `invert` for light ones.
 */
export function renderUnicode(input: RenderInput, options: UnicodeOptions = {}): string {
  const { grid, symbol, width } = prepare(input, options, options.height ?? 4)
  const isQr = symbol.kind === 'qr'
  const dark = options.darkChar ?? (isQr ? '  ' : ' ')
  const light = options.lightChar ?? (isQr ? '██' : '█')
  const lines = grid.map((row) => row.map((m) => (m ? dark : light)).join(''))
  return [...lines, ...caption(symbol, options, width, isQr ? 2 : 1)].join('\n')
}

/**
 * Renders a symbol with ANSI background colours (black on white), so it is readable on any
 * terminal theme.
 */
export function renderANSI(input: RenderInput, options: TextOptions = {}): string {
  const { grid, symbol, width } = prepare(input, options, options.height ?? 4)
  const isQr = symbol.kind === 'qr'
  const cell = isQr ? '  ' : ' '
  const lines = grid.map((row) => {
    let line = ''
    for (let x = 0; x < row.length; ) {
      let end = x
      while (end < row.length && row[end] === row[x]) end++
      line += `\x1b[${row[x] ? 40 : 107}m${cell.repeat(end - x)}\x1b[0m`
      x = end
    }
    return line
  })
  return [...lines, ...caption(symbol, options, width, isQr ? 2 : 1)].join('\n')
}

/**
 * Renders a symbol at half height by packing two rows into each line with `▀`, `▄` and `█`.
 * This is the most compact text rendering and keeps QR modules square.
 */
export function renderUnicodeCompact(input: RenderInput, options: CompactOptions = {}): string {
  // Barcodes: `height` is counted in text lines, each made of two rows.
  const symbolForRows = resolveSymbol(input, options)
  const rows = symbolForRows.kind === 'barcode' ? (options.height ?? 4) * 2 : 0
  const { grid, symbol, width } = prepare(symbolForRows, options, rows)
  const light = (x: number, y: number) => !(grid[y]?.[x] ?? false)

  const lines: string[] = []
  for (let y = 0; y < grid.length; y += 2) {
    let line = ''
    for (let x = 0; x < width; x++) {
      const top = light(x, y)
      const bottom = light(x, y + 1)
      if (options.ansi) {
        // black ink on a white background
        line += top && bottom ? ' ' : top ? '▄' : bottom ? '▀' : '█'
      } else {
        line += top && bottom ? '█' : top ? '▀' : bottom ? '▄' : ' '
      }
    }
    lines.push(options.ansi ? `\x1b[30;107m${line}\x1b[0m` : line)
  }
  return [...lines, ...caption(symbol, options, width, 1)].join('\n')
}
