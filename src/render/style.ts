// Copyright (c) 2026 Xerobi Labs (https://xerobi.com)
// SPDX-License-Identifier: MIT
// Author: Anis Afifi

/**
 * Geometry for styled QR codes (dot shapes, finder shapes, logo cut-out), shared by the SVG
 * and PNG renderers. Every shape is a box with four independent corner radii, in module units.
 */

import type { QrInput, QrResult } from '../qr/encode.ts'
import type { QrEcc } from '../qr/tables.ts'
import {
  type Code,
  isSymbol,
  type RenderInput,
  type RenderOptions,
  resolveSymbol,
} from './input.ts'

//  -----------------------------------------------------------------------------------------------------

/** The available module shapes. */
export const DOT_STYLES = [
  'square',
  'dots',
  'rounded',
  'classy',
  'classy-rounded',
  'extra-rounded',
] as const

/** Shape of data modules and of the finder ("corner") patterns. */
export type DotStyle = (typeof DOT_STYLES)[number]

/** Visual styling of QR codes. */
export interface StyleOptions {
  /** Shape of the data modules (QR only). @default 'square' */
  dotStyle?: DotStyle
  /** Shape of the outer ring of the three corner patterns (QR only). @default 'square' */
  cornerStyle?: DotStyle
  /** Shape of the centre of the three corner patterns (QR only). @default 'square' */
  cornerDotStyle?: DotStyle
  /** Colour of the corner rings. @default the foreground colour */
  cornerColor?: string
  /** Colour of the corner centres. @default `cornerColor`, then the foreground colour */
  cornerDotColor?: string
}

/** Size and appearance of the area around a logo. */
export interface LogoPlacement {
  /** Logo width and height as a fraction of the symbol width (without quiet zone). @default 0.2 */
  size?: number
  /** Clear space around the logo, in modules. @default 0.5 */
  padding?: number
  /**
   * Corner rounding of the logo and its plate, as a fraction of their side: `0` is sharp and
   * `0.5` is a circle. @default 0.2
   */
  radius?: number
  /** Colour of a plate behind the logo. @default none (the QR background shows) */
  background?: string
}

/** Corner radii: top-left, top-right, bottom-right, bottom-left. */
export type Radii = readonly [number, number, number, number]

/** A square with its own radius for each corner. */
export interface Shape {
  x: number
  y: number
  size: number
  radii: Radii
}

/** The shapes that draw one corner pattern. */
export interface FinderShape {
  outer: Shape
  /** The hole in the ring. */
  hole: Shape
  centre: Shape
}

/** Computed position of a logo. */
export interface LogoBox {
  /** The logo itself. */
  x: number
  y: number
  size: number
  /** Corner rounding as a fraction of a side, 0-0.5. */
  radius: number
  /** The cleared square behind it, in whole modules. */
  clear: { x: number; y: number; size: number }
}

/** All shapes of a styled QR code. */
export interface StyledLayout {
  modules: Shape[]
  finders: FinderShape[]
  logo?: LogoBox
}

/** Share of all modules a logo may hide, per error correction level (about half the headroom). */
const MAX_COVER: Record<QrEcc, number> = { L: 0.04, M: 0.08, Q: 0.14, H: 0.2 }

type Quad = [number, number, number, number]
const all = (r: number): Radii => [r, r, r, r]
const diagonal = (main: number, other: number): Radii => [main, other, main, other]

const RING: Record<DotStyle, Radii> = {
  square: all(0),
  dots: all(3.5),
  rounded: all(1.5),
  classy: diagonal(2, 0),
  'classy-rounded': diagonal(3, 1),
  'extra-rounded': all(2.5),
}

const CENTRE: Record<DotStyle, Radii> = {
  square: all(0),
  dots: all(1.5),
  rounded: all(0.6),
  classy: diagonal(1.2, 0),
  'classy-rounded': diagonal(1.5, 0.5),
  'extra-rounded': all(1),
}

/** Tells whether any styling or a logo was requested. */
export function hasStyle(o: StyleOptions & { logo?: unknown }): boolean {
  return Boolean(
    o.logo ||
      (o.dotStyle && o.dotStyle !== 'square') ||
      (o.cornerStyle && o.cornerStyle !== 'square') ||
      (o.cornerDotStyle && o.cornerDotStyle !== 'square') ||
      o.cornerColor ||
      o.cornerDotColor,
  )
}

/**
 * {@link resolveSymbol} for the image renderers: text with a logo defaults to ECC `H`, and
 * styling a barcode is rejected rather than silently ignored.
 */
export function resolveStyled(
  input: RenderInput,
  options: RenderOptions & StyleOptions & { logo?: unknown },
): Code {
  for (const key of ['dotStyle', 'cornerStyle', 'cornerDotStyle'] as const) {
    const value = options[key]
    if (value !== undefined && !DOT_STYLES.includes(value)) {
      throw new RangeError(`${key} must be one of ${DOT_STYLES.join(', ')} (got "${value}")`)
    }
  }
  const code =
    options.logo && !isSymbol(input)
      ? resolveSymbol(input as QrInput, {
          ...options,
          ecc: options.ecc ?? 'H',
          // A 21-module (version 1) symbol has no room for a logo between its corners.
          minVersion: Math.max(options.minVersion ?? 1, 2),
        })
      : resolveSymbol(input, options)
  if (code.kind === 'barcode' && hasStyle(options)) {
    throw new RangeError('Logo, dot and corner styles apply to QR codes only')
  }
  return code
}

function logoBox(qr: QrResult, logo: LogoPlacement): LogoBox {
  const fraction = logo.size ?? 0.2
  const padding = logo.padding ?? 0.5
  const radius = logo.radius ?? 0.2
  if (!(radius >= 0 && radius <= 0.5)) throw new RangeError('logo.radius must be from 0 to 0.5')
  if (!(fraction > 0 && fraction < 1)) throw new RangeError('logo.size must be between 0 and 1')
  if (!(Number.isFinite(padding) && padding >= 0)) {
    throw new RangeError('logo.padding must be zero or greater')
  }
  const size = qr.size * fraction
  // QR sizes are odd, so an odd number of modules sits exactly in the middle.
  let clear = Math.ceil(size + padding * 2 - 1e-9)
  if (clear % 2 === 0) clear++
  const cover = (clear * clear) / (qr.size * qr.size)
  if (cover > MAX_COVER[qr.ecc] || clear > qr.size - 16) {
    throw new RangeError(
      `Logo is too large to stay scannable at ECC ${qr.ecc} (version ${qr.version}): ` +
        'reduce logo.size or logo.padding, or raise ecc or minVersion',
    )
  }
  const at = (qr.size - size) / 2
  return {
    x: at,
    y: at,
    size,
    radius,
    clear: { x: (qr.size - clear) / 2, y: (qr.size - clear) / 2, size: clear },
  }
}

/** Corner radii of one module, from which of its four neighbours are dark. */
function moduleRadii(
  style: DotStyle,
  top: boolean,
  right: boolean,
  bottom: boolean,
  left: boolean,
): Radii {
  if (style === 'square') return all(0)
  if (style === 'dots') return all(0.5)
  const open: Quad = [
    Number(!top && !left),
    Number(!top && !right),
    Number(!bottom && !right),
    Number(!bottom && !left),
  ]
  const big = style === 'extra-rounded' || style === 'classy-rounded'
  // A full-module radius is only possible where the two neighbouring corners stay square.
  const wide: Quad = [
    Number(right && bottom),
    Number(left && bottom),
    Number(left && top),
    Number(right && top),
  ]
  const classy = style === 'classy' || style === 'classy-rounded'
  return open.map((isOpen, i) => {
    if (!isOpen || (classy && i % 2 === 1)) return 0
    return big && wide[i] ? 1 : 0.5
  }) as Quad
}

/** Computes every shape of a styled QR code. Coordinates include no quiet zone. */
export function layout(qr: QrResult, o: StyleOptions & { logo?: LogoPlacement }): StyledLayout {
  const n = qr.size
  const logo = o.logo ? logoBox(qr, o.logo) : undefined
  const inFinder = (x: number, y: number) =>
    (x < 7 && y < 7) || (x >= n - 7 && y < 7) || (x < 7 && y >= n - 7)
  const inLogo = (x: number, y: number) => {
    if (!logo) return false
    const { clear } = logo
    return x >= clear.x && y >= clear.y && x < clear.x + clear.size && y < clear.y + clear.size
  }
  const dark = (x: number, y: number) =>
    Boolean(qr.data[y]?.[x]) && !inFinder(x, y) && !inLogo(x, y)

  const style = o.dotStyle ?? 'square'
  const modules: Shape[] = []
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      if (!dark(x, y)) continue
      const radii = moduleRadii(
        style,
        dark(x, y - 1),
        dark(x + 1, y),
        dark(x, y + 1),
        dark(x - 1, y),
      )
      modules.push({ x, y, size: 1, radii })
    }
  }

  const ring = RING[o.cornerStyle ?? 'square']
  const hole = ring.map((r) => Math.max(0, r - 1)) as Quad
  const centre = CENTRE[o.cornerDotStyle ?? 'square']
  const finders = (
    [
      [0, 0],
      [n - 7, 0],
      [0, n - 7],
    ] as const
  ).map(([x, y]) => ({
    outer: { x, y, size: 7, radii: ring },
    hole: { x: x + 1, y: y + 1, size: 5, radii: hole },
    centre: { x: x + 2, y: y + 2, size: 3, radii: centre },
  }))

  return { modules, finders, logo }
}
