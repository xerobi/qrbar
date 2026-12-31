// Copyright (c) 2026 Xerobi Labs (https://xerobi.com)
// SPDX-License-Identifier: MIT
// Author: Anis Afifi

/**
 * Pixel input and binarization. Works on plain arrays, so it needs no canvas or DOM.
 */

/**
 * Pixels to scan. Compatible with the browser's `ImageData` (RGBA, 4 bytes per pixel).
 * Also accepts 3 bytes per pixel (RGB) or 1 byte per pixel (grayscale).
 */
export interface ImageLike {
  readonly data: ArrayLike<number>
  readonly width: number
  readonly height: number
}

/** A position in image pixels. */
export interface Point {
  /** Horizontal position. */
  x: number
  /** Vertical position. */
  y: number
}

/** Converts any supported pixel layout to 8-bit luminance (alpha is composited over white). */
export function toLuminance(image: ImageLike): Uint8Array {
  const { data, width, height } = image
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1) {
    throw new RangeError('Image width and height must be positive integers')
  }
  const pixels = width * height
  const lum = new Uint8Array(pixels)
  if (data.length === pixels) {
    for (let i = 0; i < pixels; i++) lum[i] = data[i] as number
  } else if (data.length === pixels * 3 || data.length === pixels * 4) {
    const stride = data.length / pixels
    for (let i = 0, p = 0; i < pixels; i++, p += stride) {
      let y =
        ((data[p] as number) * 299 +
          (data[p + 1] as number) * 587 +
          (data[p + 2] as number) * 114) /
        1000
      if (stride === 4) {
        const a = (data[p + 3] as number) / 255
        y = y * a + 255 * (1 - a)
      }
      lum[i] = y
    }
  } else {
    throw new RangeError(
      `Image data has ${data.length} values; expected ${pixels} (gray), ${pixels * 3} (RGB) or ${pixels * 4} (RGBA)`,
    )
  }
  return lum
}

/** Black/white image. `true` = dark. */
export class BitMatrix {
  readonly width: number
  readonly height: number
  readonly bits: Uint8Array

  constructor(width: number, height: number, bits?: Uint8Array) {
    this.width = width
    this.height = height
    this.bits = bits ?? new Uint8Array(width * height)
  }

  /** Out-of-range reads are light. */
  get(x: number, y: number): boolean {
    return (
      x >= 0 && y >= 0 && x < this.width && y < this.height && this.bits[y * this.width + x] === 1
    )
  }

  inverted(): BitMatrix {
    const out = new Uint8Array(this.bits.length)
    for (let i = 0; i < out.length; i++) out[i] = this.bits[i] ? 0 : 1
    return new BitMatrix(this.width, this.height, out)
  }
}

const MIN_DYNAMIC_RANGE = 24

/** Otsu's method: the gray level that best separates dark from light pixels. */
function otsu(lum: Uint8Array): number {
  const histogram = new Float64Array(256)
  for (let i = 0; i < lum.length; i++) histogram[lum[i] as number]++
  let total = 0
  for (let i = 0; i < 256; i++) total += i * (histogram[i] as number)
  let weightBack = 0
  let sumBack = 0
  let best = 0
  let bestVariance = -1
  for (let t = 0; t < 256; t++) {
    weightBack += histogram[t] as number
    if (weightBack === 0) continue
    const weightFore = lum.length - weightBack
    if (weightFore === 0) break
    sumBack += t * (histogram[t] as number)
    const meanBack = sumBack / weightBack
    const meanFore = (total - sumBack) / weightFore
    const variance = weightBack * weightFore * (meanBack - meanFore) ** 2
    if (variance > bestVariance) {
      bestVariance = variance
      best = t
    }
  }
  return best
}

/** Enlarges a grayscale image with bilinear interpolation. */
export function upscale(
  lum: Uint8Array,
  width: number,
  height: number,
  factor: number,
): Uint8Array {
  const w = width * factor
  const h = height * factor
  const out = new Uint8Array(w * h)
  for (let y = 0; y < h; y++) {
    const sy = Math.min(height - 1, Math.max(0, (y + 0.5) / factor - 0.5))
    const y0 = Math.floor(sy)
    const y1 = Math.min(height - 1, y0 + 1)
    const fy = sy - y0
    for (let x = 0; x < w; x++) {
      const sx = Math.min(width - 1, Math.max(0, (x + 0.5) / factor - 0.5))
      const x0 = Math.floor(sx)
      const x1 = Math.min(width - 1, x0 + 1)
      const fx = sx - x0
      const top =
        (lum[y0 * width + x0] as number) * (1 - fx) + (lum[y0 * width + x1] as number) * fx
      const bottom =
        (lum[y1 * width + x0] as number) * (1 - fx) + (lum[y1 * width + x1] as number) * fx
      out[y * w + x] = top * (1 - fy) + bottom * fy
    }
  }
  return out
}

/**
 * Adaptive local thresholding (block averages smoothed over a 5x5 block neighbourhood),
 * which copes with uneven lighting and shadows.
 */
export function binarize(lum: Uint8Array, width: number, height: number): BitMatrix {
  const size = Math.max(
    1,
    Math.min(Math.max(8, Math.round(Math.min(width, height) / 60)), width, height),
  )
  const subW = Math.ceil(width / size)
  const subH = Math.ceil(height / size)
  const area = size * size
  const globalThreshold = otsu(lum)

  const black = new Float64Array(subW * subH)
  for (let by = 0; by < subH; by++) {
    const y0 = Math.min(by * size, height - size)
    for (let bx = 0; bx < subW; bx++) {
      const x0 = Math.min(bx * size, width - size)
      let sum = 0
      let min = 255
      let max = 0
      for (let y = 0; y < size; y++) {
        const row = (y0 + y) * width + x0
        for (let x = 0; x < size; x++) {
          const v = lum[row + x] as number
          sum += v
          if (v < min) min = v
          if (v > max) max = v
        }
      }
      let average = sum / area
      if (max - min <= MIN_DYNAMIC_RANGE && max <= globalThreshold) {
        // Flat dark block (the inside of a module): anchor to the global threshold so a
        // grey-ish black is not mistaken for background.
        average = globalThreshold
      } else if (max - min <= MIN_DYNAMIC_RANGE) {
        // Flat light block: assume background, but follow darker neighbours.
        average = min / 2
        if (by > 0 && bx > 0) {
          const neighbour =
            ((black[(by - 1) * subW + bx] as number) +
              2 * (black[by * subW + bx - 1] as number) +
              (black[(by - 1) * subW + bx - 1] as number)) /
            4
          if (min < neighbour) average = neighbour
        }
      }
      black[by * subW + bx] = average
    }
  }

  const bits = new Uint8Array(width * height)
  for (let by = 0; by < subH; by++) {
    const top = Math.max(0, Math.min(by - 2, subH - 5))
    const bottom = Math.min(subH - 1, top + 4)
    const y0 = Math.min(by * size, height - size)
    for (let bx = 0; bx < subW; bx++) {
      const left = Math.max(0, Math.min(bx - 2, subW - 5))
      const right = Math.min(subW - 1, left + 4)
      let sum = 0
      for (let j = top; j <= bottom; j++) {
        for (let i = left; i <= right; i++) sum += black[j * subW + i] as number
      }
      const threshold = sum / ((bottom - top + 1) * (right - left + 1))
      const x0 = Math.min(bx * size, width - size)
      for (let y = 0; y < size; y++) {
        const row = (y0 + y) * width + x0
        for (let x = 0; x < size; x++) bits[row + x] = (lum[row + x] as number) <= threshold ? 1 : 0
      }
    }
  }
  return new BitMatrix(width, height, bits)
}
