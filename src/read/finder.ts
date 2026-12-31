// Copyright (c) 2026 Xerobi Labs (https://xerobi.com)
// SPDX-License-Identifier: MIT
// Author: Anis Afifi

import type { BitMatrix, Point } from './image.ts'

//  -----------------------------------------------------------------------------------------------------

/** A candidate finder pattern (the 1:1:3:1:1 bullseye at three corners of a QR Code). */
export interface Finder extends Point {
  /** Estimated module size in pixels. */
  size: number
  /** How many scan lines confirmed it. */
  count: number
}

function isRatio(c: readonly number[]): boolean {
  const total =
    (c[0] as number) + (c[1] as number) + (c[2] as number) + (c[3] as number) + (c[4] as number)
  if (total < 7) return false
  const m = total / 7
  const v = m / 2
  return (
    Math.abs((c[0] as number) - m) < v &&
    Math.abs((c[1] as number) - m) < v &&
    Math.abs((c[2] as number) - 3 * m) < 3 * v &&
    Math.abs((c[3] as number) - m) < v &&
    Math.abs((c[4] as number) - m) < v
  )
}

/**
 * Walks from (x, y) along (dx, dy) in both directions and measures the five runs around the
 * centre. Returns the sub-pixel centre along the axis and the total length, or null.
 */
function crossCheck(
  bm: BitMatrix,
  x: number,
  y: number,
  dx: number,
  dy: number,
  maxRun: number,
  reference: number,
): { center: number; total: number } | null {
  const counts = [0, 0, 0, 0, 0]
  let px = x
  let py = y
  while (bm.get(px, py)) {
    counts[2]++
    px -= dx
    py -= dy
  }
  if (!inside(bm, px, py)) return null
  while (!bm.get(px, py) && inside(bm, px, py) && (counts[1] as number) <= maxRun) {
    counts[1]++
    px -= dx
    py -= dy
  }
  if (!inside(bm, px, py) || (counts[1] as number) > maxRun) return null
  while (bm.get(px, py) && (counts[0] as number) <= maxRun) {
    counts[0]++
    px -= dx
    py -= dy
  }
  if ((counts[0] as number) > maxRun) return null

  px = x + dx
  py = y + dy
  while (bm.get(px, py)) {
    counts[2]++
    px += dx
    py += dy
  }
  if (!inside(bm, px, py)) return null
  while (!bm.get(px, py) && inside(bm, px, py) && (counts[3] as number) < maxRun) {
    counts[3]++
    px += dx
    py += dy
  }
  if (!inside(bm, px, py) || (counts[3] as number) >= maxRun) return null
  while (bm.get(px, py) && (counts[4] as number) < maxRun) {
    counts[4]++
    px += dx
    py += dy
  }
  if ((counts[4] as number) >= maxRun) return null

  const total = counts.reduce((a, b) => a + b, 0)
  if (5 * Math.abs(total - reference) >= 2 * reference) return null
  if (!isRatio(counts)) return null
  // px/py are just past the fifth run along the positive direction
  const end = dx !== 0 ? px : py
  return {
    center: end - (counts[4] as number) - (counts[3] as number) - (counts[2] as number) / 2,
    total,
  }
}

function inside(bm: BitMatrix, x: number, y: number): boolean {
  return x >= 0 && y >= 0 && x < bm.width && y < bm.height
}

/** Finds every plausible finder pattern in the image. */
export function findFinders(bm: BitMatrix): Finder[] {
  const found: Finder[] = []
  const { width, height } = bm
  const starts: number[] = []
  const lens: number[] = []

  for (let y = 0; y < height; y++) {
    starts.length = 0
    lens.length = 0
    let runStart = 0
    let color = bm.get(0, y)
    for (let x = 1; x <= width; x++) {
      const c = x < width ? bm.get(x, y) : !color
      if (c !== color) {
        // store as (isBlack ? +length : -length) encoded by parity of index below
        starts.push(runStart)
        lens.push(color ? x - runStart : -(x - runStart))
        runStart = x
        color = c
      }
    }
    for (let k = 0; k + 4 < lens.length; k++) {
      if ((lens[k] as number) <= 0) continue
      const c = [
        lens[k] as number,
        -(lens[k + 1] as number),
        lens[k + 2] as number,
        -(lens[k + 3] as number),
        lens[k + 4] as number,
      ]
      if (c.some((v) => v <= 0) || !isRatio(c)) continue

      const total = c.reduce((a, b) => a + b, 0)
      const cx0 = (starts[k + 2] as number) + (c[2] as number) / 2
      const maxRun = Math.ceil(total)
      const vertical = crossCheck(bm, Math.floor(cx0), y, 0, 1, maxRun, total)
      if (!vertical) continue
      const horizontal = crossCheck(
        bm,
        Math.floor(cx0),
        Math.floor(vertical.center),
        1,
        0,
        maxRun,
        total,
      )
      if (!horizontal) continue

      const cx = horizontal.center
      const cy = vertical.center
      const size = (horizontal.total + vertical.total) / 14
      const near = found.find(
        (f) =>
          Math.abs(f.x - cx) <= f.size * 1.5 &&
          Math.abs(f.y - cy) <= f.size * 1.5 &&
          Math.abs(f.size - size) <= f.size * 0.5 + 1,
      )
      if (near) {
        const n = near.count
        near.x = (near.x * n + cx) / (n + 1)
        near.y = (near.y * n + cy) / (n + 1)
        near.size = (near.size * n + size) / (n + 1)
        near.count = n + 1
      } else {
        found.push({ x: cx, y: cy, size, count: 1 })
      }
    }
  }
  return found
}

/** Three finder patterns that may belong to one QR symbol. */
export interface FinderTriple {
  topLeft: Finder
  topRight: Finder
  bottomLeft: Finder
  /** Lower is better. */
  score: number
}

const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)

/** Groups finders into plausible (top-left, top-right, bottom-left) triples, best first. */
export function findTriples(candidates: Finder[]): FinderTriple[] {
  const strong = candidates.filter((f) => f.count >= 2)
  const pool = (strong.length >= 3 ? strong : candidates)
    .slice()
    .sort((a, b) => b.count - a.count)
    .slice(0, 14)
  const out: FinderTriple[] = []

  for (let i = 0; i < pool.length; i++) {
    for (let j = i + 1; j < pool.length; j++) {
      for (let k = j + 1; k < pool.length; k++) {
        const trio = [pool[i], pool[j], pool[k]] as Finder[]
        const sizes = trio.map((f) => f.size)
        const sizeRatio = Math.max(...sizes) / Math.min(...sizes)
        if (sizeRatio > 1.6) continue

        // The corner finder is opposite the longest side.
        const d = [
          dist(trio[1] as Finder, trio[2] as Finder),
          dist(trio[0] as Finder, trio[2] as Finder),
          dist(trio[0] as Finder, trio[1] as Finder),
        ]
        const longest = d.indexOf(Math.max(...d))
        const corner = trio[longest] as Finder
        let a = trio[(longest + 1) % 3] as Finder
        let b = trio[(longest + 2) % 3] as Finder
        const legA = dist(corner, a)
        const legB = dist(corner, b)
        const hyp = d[longest] as number
        const avgSize = (sizes[0] as number) + (sizes[1] as number) + (sizes[2] as number)
        const meanSize = avgSize / 3
        if (Math.min(legA, legB) / meanSize < 9) continue // smaller than a version 1 symbol
        if (Math.abs(legA - legB) / Math.max(legA, legB) > 0.45) continue
        const rightAngle = Math.abs(legA * legA + legB * legB - hyp * hyp) / (hyp * hyp)
        if (rightAngle > 0.35) continue

        // y points down, so a clockwise TL -> TR -> BL has a positive cross product
        const cross = (a.x - corner.x) * (b.y - corner.y) - (a.y - corner.y) * (b.x - corner.x)
        if (cross < 0) [a, b] = [b, a]
        out.push({
          topLeft: corner,
          topRight: a,
          bottomLeft: b,
          score:
            rightAngle +
            Math.abs(legA - legB) / Math.max(legA, legB) +
            (sizeRatio - 1) -
            Math.min((trio[0] as Finder).count, 6) * 0.02,
        })
      }
    }
  }
  return out.sort((x, y) => x.score - y.score)
}
