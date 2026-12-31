// Copyright (c) 2026 Xerobi Labs (https://xerobi.com)
// SPDX-License-Identifier: MIT
// Author: Anis Afifi

import type { BitMatrix, Point } from './image.ts'

//  -----------------------------------------------------------------------------------------------------

/** Maps a point from one plane to another. */
export type Transform = (x: number, y: number) => Point

/** Solves the square system `a * x = b` in place (Gaussian elimination, partial pivoting). */
function solve(a: number[][], n: number): number[] | null {
  for (let col = 0; col < n; col++) {
    let pivot = col
    for (let r = col + 1; r < n; r++) {
      if (
        Math.abs((a[r] as number[])[col] as number) >
        Math.abs((a[pivot] as number[])[col] as number)
      )
        pivot = r
    }
    if (Math.abs((a[pivot] as number[])[col] as number) < 1e-12) return null
    ;[a[col], a[pivot]] = [a[pivot] as number[], a[col] as number[]]
    const rowC = a[col] as number[]
    for (let r = 0; r < n; r++) {
      if (r === col) continue
      const row = a[r] as number[]
      const f = (row[col] as number) / (rowC[col] as number)
      for (let c = col; c <= n; c++) row[c] = (row[c] as number) - f * (rowC[c] as number)
    }
  }
  return a.map((row, i) => (row[n] as number) / (row[i] as number))
}

/**
 * Perspective transform mapping `src` points onto `dst` points. With exactly four pairs the
 * fit is exact; with more it is a least-squares fit (on normalised coordinates).
 */
export function homography(src: Point[], dst: Point[]): Transform | null {
  const n = src.length
  if (n < 4 || dst.length !== n) return null

  // Hartley normalisation keeps the normal equations well conditioned.
  const norm = (pts: Point[]) => {
    let cx = 0
    let cy = 0
    for (const p of pts) {
      cx += p.x
      cy += p.y
    }
    cx /= pts.length
    cy /= pts.length
    let d = 0
    for (const p of pts) d += Math.hypot(p.x - cx, p.y - cy)
    d /= pts.length
    return { cx, cy, s: d > 0 ? Math.SQRT2 / d : 1 }
  }
  const ns = norm(src)
  const nd = norm(dst)

  const m: number[][] = Array.from({ length: 8 }, () => new Array<number>(9).fill(0))
  for (let i = 0; i < n; i++) {
    const x = ((src[i] as Point).x - ns.cx) * ns.s
    const y = ((src[i] as Point).y - ns.cy) * ns.s
    const u = ((dst[i] as Point).x - nd.cx) * nd.s
    const v = ((dst[i] as Point).y - nd.cy) * nd.s
    for (const [row, rhs] of [
      [[x, y, 1, 0, 0, 0, -u * x, -u * y], u],
      [[0, 0, 0, x, y, 1, -v * x, -v * y], v],
    ] as const) {
      for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++)
          (m[r] as number[])[c] = ((m[r] as number[])[c] as number) + row[r] * row[c]
        ;(m[r] as number[])[8] = ((m[r] as number[])[8] as number) + row[r] * rhs
      }
    }
  }
  const h = solve(m, 8)
  if (!h) return null
  return (px, py) => {
    const x = (px - ns.cx) * ns.s
    const y = (py - ns.cy) * ns.s
    const w = (h[6] as number) * x + (h[7] as number) * y + 1
    return {
      x: ((h[0] as number) * x + (h[1] as number) * y + (h[2] as number)) / w / nd.s + nd.cx,
      y: ((h[3] as number) * x + (h[4] as number) * y + (h[5] as number)) / w / nd.s + nd.cy,
    }
  }
}

/**
 * Finds the four outer corners of a finder pattern by flood-filling its outer ring (which the
 * white separator isolates from everything else) and taking the extreme points along the
 * symbol's diagonals. Order: top-left, top-right, bottom-left, bottom-right.
 */
export function finderCorners(
  bm: BitMatrix,
  center: Point,
  size: number,
  ex: Point,
  ey: Point,
): [Point, Point, Point, Point] | null {
  // walk right from the centre: core (dark) -> inner ring (light) -> outer ring (dark)
  const limit = Math.ceil(size * 5)
  let x = Math.floor(center.x)
  const y = Math.floor(center.y)
  let steps = 0
  while (bm.get(x, y) && steps++ < limit) x++
  while (!bm.get(x, y) && steps++ < limit) x++
  if (!bm.get(x, y) || steps >= limit) return null

  const { width, height } = bm
  const maxPixels = Math.ceil(60 * size * size)
  const seen = new Set<number>()
  const queue: number[] = [y * width + x]
  seen.add(queue[0] as number)
  const diagonals = [
    { x: -(ex.x + ey.x), y: -(ex.y + ey.y) },
    { x: ex.x - ey.x, y: ex.y - ey.y },
    { x: ey.x - ex.x, y: ey.y - ex.y },
    { x: ex.x + ey.x, y: ex.y + ey.y },
  ]
  const best = diagonals.map(() => ({ score: -Infinity, x: 0, y: 0 }))
  for (let head = 0; head < queue.length; head++) {
    if (queue.length > maxPixels) return null // merged with something else
    const index = queue[head] as number
    const px = index % width
    const py = (index - px) / width
    for (let k = 0; k < 4; k++) {
      const d = diagonals[k] as Point
      const score = (px + 0.5 - center.x) * d.x + (py + 0.5 - center.y) * d.y
      const b = best[k] as { score: number; x: number; y: number }
      if (score > b.score) {
        b.score = score
        b.x = px
        b.y = py
      }
    }
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue
        const nx = px + dx
        const ny = py + dy
        if (nx < 0 || ny < 0 || nx >= width || ny >= height || !bm.get(nx, ny)) continue
        const ni = ny * width + nx
        if (seen.has(ni)) continue
        seen.add(ni)
        queue.push(ni)
      }
    }
  }
  const sign = (v: number) => (Math.abs(v) < 0.3 ? 0 : Math.sign(v))
  const out = best.map((b, k) => {
    const d = diagonals[k] as Point
    return { x: b.x + 0.5 + 0.5 * sign(d.x), y: b.y + 0.5 + 0.5 * sign(d.y) }
  })
  return out as [Point, Point, Point, Point]
}
