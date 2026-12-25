// Copyright (c) 2026 Xerobi Labs (https://xerobi.com)
// SPDX-License-Identifier: MIT
// Author: Anis Afifi

import type { BarcodeResult } from '../barcode/index.ts'
import type { QrResult } from '../qr/encode.ts'
import { type RenderInput, type RenderOptions, resolveBorder, resolveSymbol } from './input.ts'

//  -----------------------------------------------------------------------------------------------------

export interface SvgOptions extends RenderOptions {
  /** Pixels per module (QR) or per narrow bar (barcode). @default 10 for QR, 2 for barcodes */
  moduleSize?: number
  /** Colour of dark modules. @default 'black' */
  foreground?: string
  /** Colour of light modules and the quiet zone. `null` or `'transparent'` for none. @default 'white' */
  background?: string | null
  /** Omit `width`/`height` so the SVG scales to its container. @default false */
  responsive?: boolean
  /** Barcode bar height in pixels. @default 80 */
  height?: number
  /** Print the human-readable value under a barcode. @default true */
  text?: boolean
  /** Barcode text size in pixels. @default 14 */
  fontSize?: number
  /** Barcode text font. @default 'monospace' */
  fontFamily?: string
  /** Vertical padding around a barcode in pixels. @default 4 */
  margin?: number
}

const escapeXml = (value: string) =>
  value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')

const num = (n: number) => String(Math.round(n * 1000) / 1000)

function finish(
  body: string,
  width: number,
  height: number,
  o: SvgOptions,
  background: string | null,
): string {
  const size = o.responsive ? '' : ` width="${num(width)}" height="${num(height)}"`
  const rect = background
    ? `<rect width="${num(width)}" height="${num(height)}" fill="${escapeXml(background)}"/>`
    : ''
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${num(width)} ${num(height)}"${size}>${rect}${body}</svg>`
}

function qrSvg(qr: QrResult, o: SvgOptions, foreground: string, background: string | null): string {
  const border = resolveBorder(qr, o.border)
  const moduleSize = o.moduleSize ?? 10
  const total = qr.size + border * 2

  // One rectangle per horizontal run of dark modules, in module units.
  const d: string[] = []
  for (let y = 0; y < qr.size; y++) {
    const row = qr.data[y] as boolean[]
    for (let x = 0; x < qr.size; ) {
      if (!row[x]) {
        x++
        continue
      }
      let end = x
      while (end < qr.size && row[end]) end++
      d.push(`M${x + border} ${y + border}h${end - x}v1h-${end - x}z`)
      x = end
    }
  }
  const path = `<path fill="${escapeXml(foreground)}" shape-rendering="crispEdges" d="${d.join('')}"/>`
  const svg = finish(path, total, total, { ...o, responsive: true }, background)
  if (o.responsive) return svg
  const px = num(total * moduleSize)
  return svg.replace('<svg ', `<svg width="${px}" height="${px}" `)
}

function barcodeSvg(
  code: BarcodeResult,
  o: SvgOptions,
  foreground: string,
  background: string | null,
): string {
  const border = resolveBorder(code, o.border)
  const moduleSize = o.moduleSize ?? 2
  const barHeight = o.height ?? 80
  const margin = o.margin ?? 4
  const fontSize = o.fontSize ?? 14
  const showText = o.text !== false
  const textZone = showText ? fontSize + 2 : 0
  const width = (code.modules.length + border * 2) * moduleSize
  const height = margin * 2 + barHeight + textZone

  const guarded = (x: number) => code.guards.some(([s, e]) => x >= s && x < e)
  const runs: string[] = []
  const add = (start: number, end: number, tall: boolean) => {
    const h = barHeight + (tall && showText ? fontSize * 0.7 : 0)
    runs.push(
      `M${num((start + border) * moduleSize)} ${margin}h${num((end - start) * moduleSize)}v${num(h)}h-${num((end - start) * moduleSize)}z`,
    )
  }
  for (let x = 0; x < code.modules.length; ) {
    if (!code.modules[x]) {
      x++
      continue
    }
    const tall = guarded(x)
    let end = x
    while (end < code.modules.length && code.modules[end] && guarded(end) === tall) end++
    add(x, end, tall)
    x = end
  }

  let body = `<path fill="${escapeXml(foreground)}" shape-rendering="crispEdges" d="${runs.join('')}"/>`
  if (showText) {
    const family = escapeXml(o.fontFamily ?? 'monospace')
    const y = margin + barHeight + fontSize
    for (const label of code.labels) {
      const cx = (border + (label.start + label.end) / 2) * moduleSize
      body += `<text x="${num(cx)}" y="${num(y)}" font-family="${family}" font-size="${fontSize}" text-anchor="middle" fill="${escapeXml(foreground)}">${escapeXml(label.text)}</text>`
    }
  }
  return finish(body, width, height, o, background)
}

/**
 * Renders a QR code or barcode as an SVG string. Pass an encoded symbol, or text/bytes to
 * encode as a QR code (QR options such as `ecc` are then honoured).
 */
export function renderSVG(input: RenderInput, options: SvgOptions = {}): string {
  const code = resolveSymbol(input, options)
  let foreground = options.foreground ?? 'black'
  let background: string | null = options.background === undefined ? 'white' : options.background
  if (background === 'transparent' || background === 'none') background = null
  if (options.invert) {
    const swapped = background ?? 'white'
    background = foreground
    foreground = swapped
  }
  return code.kind === 'qr'
    ? qrSvg(code, options, foreground, background)
    : barcodeSvg(code, options, foreground, background)
}
