// Copyright (c) 2026 Xerobi Labs (https://xerobi.com)
// SPDX-License-Identifier: MIT
// Author: Anis Afifi

import type { BarcodeResult } from '../barcode/index.ts'
import type { QrResult } from '../qr/encode.ts'
import { type RenderInput, type RenderOptions, resolveBorder } from './input.ts'
import {
  hasStyle,
  type LogoPlacement,
  layout,
  resolveStyled,
  type Shape,
  type StyleOptions,
} from './style.ts'

//  -----------------------------------------------------------------------------------------------------

/** Logo placed on an SVG QR code. */
export interface SvgLogo extends LogoPlacement {
  /**
   * Image URL or `data:` URL placed in the middle of a QR code. Use a `data:` URL if the SVG
   * will be shown through `<img>`, which does not load external files.
   */
  src: string
}

/** Options for `renderSVG`. */
export interface SvgOptions extends RenderOptions, StyleOptions {
  /** Logo in the middle of a QR code. Text input then defaults to ECC `H`. */
  logo?: SvgLogo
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

/** Clockwise path of a box with individual corner radii. */
function shapePath({ x, y, size, radii: [tl, tr, br, bl] }: Shape, border: number): string {
  const left = x + border
  const top = y + border
  const right = left + size
  const bottom = top + size
  const arc = (r: number, toX: number, toY: number) =>
    r > 0 ? `A${num(r)} ${num(r)} 0 0 1 ${num(toX)} ${num(toY)}` : ''
  return (
    `M${num(left + tl)} ${num(top)}H${num(right - tr)}${arc(tr, right, top + tr)}` +
    `V${num(bottom - br)}${arc(br, right - br, bottom)}` +
    `H${num(left + bl)}${arc(bl, left, bottom - bl)}` +
    `V${num(top + tl)}${arc(tl, left + tl, top)}Z`
  )
}

function styledQrSvg(
  qr: QrResult,
  o: SvgOptions,
  foreground: string,
  background: string | null,
): string {
  const border = resolveBorder(qr, o.border)
  const total = qr.size + border * 2
  const { modules, finders, logo } = layout(qr, o)
  const ringColor = o.cornerColor ?? foreground
  const centreColor = o.cornerDotColor ?? ringColor
  const path = (color: string, d: string, extra = '') =>
    `<path fill="${escapeXml(color)}"${extra} d="${d}"/>`

  let body = path(foreground, modules.map((s) => shapePath(s, border)).join(''))
  body += path(
    ringColor,
    finders.map((f) => shapePath(f.outer, border) + shapePath(f.hole, border)).join(''),
    ' fill-rule="evenodd"',
  )
  body += path(centreColor, finders.map((f) => shapePath(f.centre, border)).join(''))

  if (logo && o.logo) {
    if (o.logo.background) {
      const { x, y, size } = logo.clear
      body += `<rect x="${x + border}" y="${y + border}" width="${size}" height="${size}" rx="${num(logo.radius * size)}" fill="${escapeXml(o.logo.background)}"/>`
    }
    let clip = ''
    if (logo.radius > 0) {
      const x = num(logo.x + border)
      const side = num(logo.size)
      const rx = num(logo.radius * logo.size)
      // The id describes the geometry, so inlined SVGs that share one also share a shape.
      const id = `qrbar-logo-${x}-${side}-${rx}`.replace(/\./g, '_')
      body += `<clipPath id="${id}"><rect x="${x}" y="${x}" width="${side}" height="${side}" rx="${rx}"/></clipPath>`
      clip = ` clip-path="url(#${id})"`
    }
    body += `<image${clip} x="${num(logo.x + border)}" y="${num(logo.y + border)}" width="${num(logo.size)}" height="${num(logo.size)}" preserveAspectRatio="xMidYMid meet" href="${escapeXml(o.logo.src)}"/>`
  }

  const svg = finish(body, total, total, { ...o, responsive: true }, background)
  if (o.responsive) return svg
  const px = num(total * (o.moduleSize ?? 10))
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
  const code = resolveStyled(input, options)
  let foreground = options.foreground ?? 'black'
  let background: string | null = options.background === undefined ? 'white' : options.background
  if (background === 'transparent' || background === 'none') background = null
  if (options.invert) {
    const swapped = background ?? 'white'
    background = foreground
    foreground = swapped
  }
  if (code.kind !== 'qr') return barcodeSvg(code, options, foreground, background)
  const draw = hasStyle(options) ? styledQrSvg : qrSvg
  return draw(code, options, foreground, background)
}
