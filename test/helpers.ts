// Copyright (c) 2026 Xerobi Labs (https://xerobi.com)
// SPDX-License-Identifier: MIT
// Author: Anis Afifi

import type { ImageLike } from '../src/index.ts'

//  -----------------------------------------------------------------------------------------------------

/** Draws a module grid as black squares on white, with a quiet zone. Returns RGBA pixels. */
export function rasterize(
  grid: boolean[][],
  scale: number,
  quiet = 4,
): ImageLike & { data: Uint8ClampedArray } {
  const size = grid.length + quiet * 2
  const width = size * scale
  const data = new Uint8ClampedArray(width * width * 4).fill(255)
  for (let y = 0; y < grid.length; y++) {
    for (let x = 0; x < grid.length; x++) {
      if (!grid[y]?.[x]) continue
      for (let dy = 0; dy < scale; dy++) {
        for (let dx = 0; dx < scale; dx++) {
          const i = (((y + quiet) * scale + dy) * width + (x + quiet) * scale + dx) * 4
          data[i] = data[i + 1] = data[i + 2] = 0
        }
      }
    }
  }
  return { data, width, height: width }
}

/** A row of bars repeated `height` times, with quiet zones. */
export function rasterizeBars(modules: boolean[], scale: number, height: number, quiet = 10) {
  const width = (modules.length + quiet * 2) * scale
  const data = new Uint8ClampedArray(width * height * 4).fill(255)
  for (let x = 0; x < modules.length; x++) {
    if (!modules[x]) continue
    for (let dx = 0; dx < scale; dx++) {
      for (let y = 0; y < height; y++) {
        const i = (y * width + (x + quiet) * scale + dx) * 4
        data[i] = data[i + 1] = data[i + 2] = 0
      }
    }
  }
  return { data, width, height }
}

/** Rotates an RGBA image about its centre (bilinear), onto a larger white canvas. */
export function rotate(image: ImageLike, degrees: number): ImageLike & { data: Uint8ClampedArray } {
  const rad = (degrees * Math.PI) / 180
  const cos = Math.cos(rad)
  const sin = Math.sin(rad)
  const size = Math.ceil(Math.hypot(image.width, image.height))
  const out = new Uint8ClampedArray(size * size * 4).fill(255)
  const src = image.data
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = x - size / 2
      const dy = y - size / 2
      const sx = cos * dx + sin * dy + image.width / 2
      const sy = -sin * dx + cos * dy + image.height / 2
      const x0 = Math.floor(sx)
      const y0 = Math.floor(sy)
      if (x0 < 0 || y0 < 0 || x0 + 1 >= image.width || y0 + 1 >= image.height) continue
      const fx = sx - x0
      const fy = sy - y0
      const at = (px: number, py: number) => src[(py * image.width + px) * 4] as number
      const v =
        at(x0, y0) * (1 - fx) * (1 - fy) +
        at(x0 + 1, y0) * fx * (1 - fy) +
        at(x0, y0 + 1) * (1 - fx) * fy +
        at(x0 + 1, y0 + 1) * fx * fy
      const o = (y * size + x) * 4
      out[o] = out[o + 1] = out[o + 2] = v
    }
  }
  return { data: out, width: size, height: size }
}

/** Deterministic pseudo-random numbers. */
export function rng(seed: number) {
  let s = seed
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 2 ** 32
  }
}
